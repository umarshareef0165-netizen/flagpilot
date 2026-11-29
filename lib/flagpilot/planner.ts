// FlagPilot planner — turns a plain-English feature request into a safe,
// approval-gated Flagsmith rollout plan.
//
// Deterministic by design: every decision below is a transparent rule over
// the request text, so the same request always produces the same plan and
// the plan can be tested without any LLM. An optional Gemini pass may enrich
// the wording (see enrichWithGemini); if it is unavailable, slow, or unset,
// the deterministic plan is used as-is and labelled llmEnriched: false.
// Gemini is famously flaky (503 / timeouts) — the agent never depends on it.

import type { RolloutPlan, Variant } from "./types";

const STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "to", "of", "for", "with", "on", "in", "at",
  "please", "can", "we", "i", "want", "need", "should", "would", "let", "us",
  "new", "feature", "roll", "out", "rollout", "release", "launch", "add",
  "make", "build", "create", "enable", "please", "first", "then", "slowly",
  "gradual", "gradually", "careful", "carefully", "cautious", "safe", "safely",
  "everyone", "all", "ship", "test",
]);

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/__+/g, "_")
    .slice(0, 60) || "feature_flag";
}

function keywords(request: string): string[] {
  return request
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
}

function detectSegment(request: string): { segment: string; rule: string } {
  const r = request.toLowerCase();
  if (/paying|premium|pro |paid|subscriber/.test(r))
    return {
      segment: "Paying customers",
      rule: "trait plan != free AND trait paying == true",
    };
  if (/beta|early access|testers?/.test(r))
    return {
      segment: "Beta testers",
      rule: "trait beta_opt_in == true",
    };
  if (/internal|staff|team|employee|dogfood/.test(r))
    return {
      segment: "Internal staff only",
      rule: "trait email ends with your company domain",
    };
  if (/new users?|new signups?|onboarding/.test(r))
    return {
      segment: "New users (signed up in the last 7 days)",
      rule: "trait account_age_days <= 7",
    };
  if (/us |usa|united states|america|uk\b|europe|eu\b/.test(r))
    return {
      segment: "Users in the mentioned region",
      rule: "trait country in the requested region",
    };
  if (/mobile|ios|android|app users?/.test(r))
    return {
      segment: "Mobile app users",
      rule: "trait platform in [ios, android]",
    };
  return {
    segment: "All users (gradual rollout)",
    rule: "no segment — percentage rollout only",
  };
}

function detectVariants(request: string, flagKey: string): Variant[] {
  const r = request.toLowerCase();
  // A/B style requests: "old vs new", "two designs", "A/B test", "compare".
  if (/ vs |versus|a\/b|two (designs|versions|variants)|compare|old and new/.test(r)) {
    return [
      { key: "control", label: "Current version", allocation: 50 },
      { key: "treatment", label: "New version", allocation: 50 },
    ];
  }
  // Three-way: "three options", "red/green/blue", etc.
  if (/three (options|variants|versions|designs)/.test(r)) {
    return [
      { key: "control", label: "Current version", allocation: 34 },
      { key: "variant_a", label: "Option A", allocation: 33 },
      { key: "variant_b", label: "Option B", allocation: 33 },
    ];
  }
  // Default: boolean-style rollout, control vs treatment.
  return [
    { key: "control", label: "Off — current experience", allocation: 0, value: "off" },
    { key: "treatment", label: `On — ${flagKey.replace(/_/g, " ")}`, allocation: 100, value: "on" },
  ];
}

function detectStages(request: string): { percent: number; gate: string }[] {
  const r = request.toLowerCase();
  const pct = [...r.matchAll(/(\d{1,3})\s*%/g)].map((m) => parseInt(m[1], 10)).filter((n) => n > 0 && n <= 100);
  if (pct.length >= 2) {
    const stages = [...new Set(pct)].sort((a, b) => a - b);
    return stages.map((p, i) => ({
      percent: p,
      gate:
        i === stages.length - 1
          ? `Hold at ${p}% for 24h, confirm the success metric, then remove the flag.`
          : `No error-rate regression and metric stable for 24h before the next stage.`,
    }));
  }
  if (/all at once|100%|everyone|full/.test(r))
    return [{ percent: 100, gate: "Kill switch armed first; monitor the metric for 24h." }];
  if (/cautious|careful|slow|gradual/.test(r))
    return [
      { percent: 5, gate: "No error-rate regression for 24h." },
      { percent: 25, gate: "Success metric neutral or better for 24h." },
      { percent: 100, gate: "Hold 24h, confirm metric, then remove the flag." },
    ];
  // Default safe staged rollout.
  return [
    { percent: 10, gate: "No error-rate regression for 24h." },
    { percent: 50, gate: "Success metric neutral or better for 24h." },
    { percent: 100, gate: "Hold 24h, confirm metric, then remove the flag." },
  ];
}

function detectMetric(request: string): string {
  const r = request.toLowerCase();
  if (/checkout|purchase|buy|payment/.test(r)) return "checkout_completed";
  if (/signup|sign.?up|register/.test(r)) return "signup_completed";
  if (/click|ctr/.test(r)) return "primary_cta_clicked";
  if (/error|crash|bug/.test(r)) return "error_rate (must not rise)";
  if (/retention|return|come back/.test(r)) return "day_7_retention";
  if (/onboard|setup|quiz/.test(r)) return "onboarding_completed";
  if (/search/.test(r)) return "search_result_clicked";
  return "feature_used (first meaningful action in the new experience)";
}

function titleCaseFlag(request: string): { key: string; name: string } {
  const words = keywords(request).slice(0, 4);
  const key = slugify(words.join("_"));
  const name = words.map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
  return { key, name: name || "Feature Flag" };
}

export function planRollout(request: string, opts: { now?: Date } = {}): RolloutPlan {
  const trimmed = request.trim();
  if (!trimmed) throw new Error("Feature request must not be empty.");
  const { key, name } = titleCaseFlag(trimmed);
  const variants = detectVariants(trimmed, key);
  const { segment, rule } = detectSegment(trimmed);
  const stages = detectStages(trimmed);
  const metric = detectMetric(trimmed);
  const isMultivariate = variants.length > 1 && variants.some((v) => v.key !== "control" || v.allocation > 0) && / vs |versus|a\/b|two (designs|versions|variants)|compare|three (options|variants|versions|designs)/.test(trimmed.toLowerCase());
  const type = isMultivariate ? "MULTIVARIATE" : "FLAG";
  const now = (opts.now ?? new Date()).toISOString();

  return {
    request: trimmed,
    flagKey: key,
    flagName: name,
    description: `FlagPilot rollout for: ${trimmed}`,
    type,
    variants,
    segment,
    segmentRule: rule,
    stages,
    killSwitchKey: `${key}_kill_switch`,
    metric,
    hypothesis: `Shipping "${name}" behind a flag to ${segment.toLowerCase()} will improve ${metric} without raising errors. Staged rollout (${stages.map((s) => s.percent + "%").join(" → ")}) limits blast radius at every step.`,
    risks: [
      "Treatment variant could regress the success metric — caught at the first stage gate.",
      "Segment rule may match the wrong users — verify the segment in Flagsmith before approving.",
      "Flag left on after full rollout becomes flag debt — the plan ends with flag removal.",
    ],
    rollback: [
      `Flip ${key} OFF in Flagsmith (or flip ${key}_kill_switch ON) — no redeploy needed.`,
      "Confirm the control experience is restored for the segment.",
      "Archive the flag and note the reason in the audit log.",
    ],
    llmEnriched: false,
    createdAt: now,
  };
}

/** Optional Gemini enrichment. Never throws: on any failure it returns null
 *  and the caller keeps the deterministic plan. */
export async function enrichWithGemini(
  plan: RolloutPlan,
  apiKey: string | undefined,
  fetchFn: typeof fetch = fetch,
): Promise<RolloutPlan | null> {
  if (!apiKey) return null;
  try {
    const res = await fetchFn(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `Rewrite this rollout hypothesis in one crisp sentence, and list one extra risk a careful engineer would watch. Feature request: "${plan.request}". Flag: ${plan.flagKey}. Metric: ${plan.metric}. Reply as JSON: {"hypothesis": "...", "extraRisk": "..."}`,
                },
              ],
            },
          ],
        }),
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    const json = JSON.parse(text.replace(/```json|```/g, "").trim()) as {
      hypothesis?: string;
      extraRisk?: string;
    };
    if (!json.hypothesis) return null;
    return {
      ...plan,
      hypothesis: json.hypothesis,
      risks: json.extraRisk ? [...plan.risks, json.extraRisk] : plan.risks,
      llmEnriched: true,
    };
  } catch {
    return null; // Gemini 503 / timeout / bad key — deterministic plan stands.
  }
}
