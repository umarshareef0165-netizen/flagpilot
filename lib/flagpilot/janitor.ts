// Stale-flag janitor — the second Track 02 job: "agent that opens PRs to
// remove stale flags" (official brief idea list).
//
// Heuristics are conservative and transparent: a flag is only called stale
// when it is OFF and old, or OFF and looks seasonal/legacy by name. The
// janitor NEVER deletes anything by itself — it proposes, with a removal
// checklist (code references to delete, tests to run), and deletion needs
// the same explicit approval as a rollout.

import type { FlagSummary, StaleFlagReport } from "./types";

const STALE_NAME_PATTERNS = [
  /legacy/i, /deprecated/i, /old_/i, /_v1$/, /christmas|halloween|easter|black.?friday|_202[0-4]/i,
  /temp/i, /test_flag/i, /unused/i,
];

export function isStale(flag: FlagSummary, now: Date = new Date()): string[] {
  const reasons: string[] = [];
  const created = flag.createdDate ? new Date(flag.createdDate) : null;
  const ageDays = created && !isNaN(created.getTime()) ? (now.getTime() - created.getTime()) / 86400000 : null;

  if (!flag.enabled && ageDays !== null && ageDays > 90) {
    reasons.push(`Disabled for ${Math.round(ageDays)} days (created ${flag.createdDate.slice(0, 10)}).`);
  }
  if (!flag.enabled && STALE_NAME_PATTERNS.some((p) => p.test(flag.name))) {
    reasons.push(`Name looks legacy/seasonal ("${flag.name}").`);
  }
  if (!flag.enabled && ageDays !== null && ageDays > 30 && /superseded|replaced|migrated/i.test(flag.description)) {
    reasons.push(`Description says it was superseded or replaced.`);
  }
  return reasons;
}

export function findStaleFlags(flags: FlagSummary[], now: Date = new Date()): StaleFlagReport[] {
  return flags
    .map((flag) => {
      const reasons = isStale(flag, now);
      if (!reasons.length) return null;
      return {
        flag,
        reasons,
        recommendation: `Archive "${flag.name}" in Flagsmith and remove its code references.`,
        removalChecklist: [
          `Search the codebase for "${flag.name}" and delete every branch that reads it.`,
          "Delete the flag's tests that only cover the old branch, keep the rest green.",
          `Archive the flag in Flagsmith (DELETE /projects/{id}/features/${flag.id}/) after the code ships.`,
          "Note the removal in the audit log so the team knows the flag is gone for good.",
        ],
      } satisfies StaleFlagReport;
    })
    .filter((r): r is StaleFlagReport => r !== null);
}

// Deterministic variant explanation: which variant an identity would get.
// Flagsmith splits multivariate traffic by percentage; we mirror that with
// a stable hash of identity + flag key so the same user always lands on the
// same variant. Labelled "simulated evaluation" in the UI — Flagsmith
// evaluates the same way server-side.
export function hashVariant(identityKey: string, flagKey: string, allocations: { key: string; allocation: number }[]): string {
  const input = `${identityKey}:${flagKey}`;
  let h = 0;
  for (let i = 0; i < input.length; i++) h = (h * 31 + input.charCodeAt(i)) >>> 0;
  const roll = h % 100;
  let acc = 0;
  for (const a of allocations) {
    acc += a.allocation;
    if (roll < acc) return a.key;
  }
  return allocations[allocations.length - 1]?.key ?? "control";
}

export function explainFlags(
  identityKey: string,
  traits: Record<string, string>,
  flags: FlagSummary[],
): { identityKey: string; traits: Record<string, string>; flags: { key: string; enabled: boolean; variant: string | null; reason: string }[] } {
  return {
    identityKey,
    traits,
    flags: flags.map((f) => {
      if (!f.enabled) {
        return { key: f.name, enabled: false, variant: null, reason: "Flag is OFF — the control experience is served to everyone." };
      }
      if (f.multivariateOptions?.length) {
        const variant = hashVariant(identityKey, f.name, f.multivariateOptions.map((o) => ({ key: o.value, allocation: o.defaultPercentageAllocation ?? 0 })));
        return {
          key: f.name,
          enabled: true,
          variant,
          reason: `Multivariate split — this identity hashes into the "${variant}" bucket (${f.multivariateOptions.map((o) => `${o.value} ${o.defaultPercentageAllocation ?? 0}%`).join(" / ")}).`,
        };
      }
      return { key: f.name, enabled: true, variant: "on", reason: "Flag is ON for all users in this environment (no segment restriction on the flag itself)." };
    }),
  };
}
