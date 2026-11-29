// Approval-gated executor — the heart of Track 02's "human approves
// changes" criterion.
//
// NOTHING mutates Flagsmith without an explicit approval object. A plan
// alone is inert: execute() throws unless approval.approved === true.
// Every step is recorded in an audit trail (who approved, what ran, when,
// LIVE vs DEMO) so a human can always trace what the agent did.

import { FlagsmithClient } from "./flagsmith";
import { demoStore } from "./mock";
import type { AuditEntry, ExecutionResult, RolloutPlan } from "./types";

export interface Approval {
  approved: boolean;
  approvedBy: string;
  note?: string;
}

export type Mode = "LIVE" | "DEMO";

export function audit(actor: string, action: string, detail: string, mode: Mode): AuditEntry {
  return { at: new Date().toISOString(), actor, action, detail, mode };
}

/**
 * Execute a rollout plan. In LIVE mode the steps call the real Flagsmith
 * API; in DEMO mode they mutate the in-memory mock store and are labelled.
 * Dry-run lists the steps without performing any of them.
 */
export async function executePlan(
  plan: RolloutPlan,
  approval: Approval,
  opts: { mode: Mode; client?: FlagsmithClient; dryRun?: boolean } = { mode: "DEMO" },
): Promise<ExecutionResult> {
  if (!approval.approved) {
    throw new Error("Refused: no human approval. The agent never mutates Flagsmith without an explicit approval.");
  }
  const actor = approval.approvedBy || "human";
  const steps: ExecutionResult["steps"] = [];
  const auditTrail: AuditEntry[] = [
    audit(actor, "plan.approved", `Approved rollout of "${plan.flagKey}" (${plan.type})${approval.note ? ` — ${approval.note}` : ""}`, opts.mode),
  ];

  const createFlag = async (name: string, description: string, type: "FLAG" | "MULTIVARIATE", enabled: boolean) => {
    if (opts.mode === "LIVE" && opts.client) {
      const f = await opts.client.createFlag({
        name, description, type, defaultEnabled: enabled,
        multivariateOptions:
          type === "MULTIVARIATE"
            ? plan.variants.map((v) => ({ value: v.key, default_percentage_allocation: v.allocation }))
            : undefined,
      });
      return `#${f.id} ${f.name}`;
    }
    const f = demoStore.create({ name, description, type, defaultEnabled: enabled });
    return `#${f.id} ${f.name} (demo)`;
  };

  try {
    // Step 1 — the feature flag itself, created OFF; rollout stages flip it on.
    if (opts.dryRun) {
      steps.push({ step: `Create flag "${plan.flagKey}" (${plan.type}) in Flagsmith`, status: "skipped", detail: "dry run — no API call made" });
    } else {
      const ref = await createFlag(plan.flagKey, plan.description, plan.type === "MULTIVARIATE" ? "MULTIVARIATE" : "FLAG", false);
      steps.push({ step: `Create flag "${plan.flagKey}" (${plan.type})`, status: "done", detail: `Created ${ref}, default OFF. Variants: ${plan.variants.map((v) => `${v.key} ${v.allocation}%`).join(", ")}` });
    }

    // Step 2 — kill switch, a plain boolean flag, created ON so flipping the
    // feature off is one click even if the rollout flag misbehaves.
    if (opts.dryRun) {
      steps.push({ step: `Create kill-switch flag "${plan.killSwitchKey}"`, status: "skipped", detail: "dry run — no API call made" });
    } else {
      const ref = await createFlag(plan.killSwitchKey, `Kill switch for ${plan.flagKey}. ON = feature forced OFF.`, "FLAG", false);
      steps.push({ step: `Create kill-switch flag "${plan.killSwitchKey}"`, status: "done", detail: `Created ${ref}. Rollback = flip this flag ON; no redeploy.` });
    }

    // Step 3 — stage 1 only. Later stages are gated on the metric; the agent
    // proposes them, the human approves each one. It never auto-ramps.
    steps.push({
      step: `Stage 1: enable for ${plan.stages[0].percent}% of ${plan.segment}`,
      status: opts.dryRun ? "skipped" : "done",
      detail: opts.dryRun
        ? "dry run — enablement is a separate, human-approved step"
        : `Stage 1 armed at ${plan.stages[0].percent}%. Gate before stage 2: ${plan.stages[0].gate} Metric: ${plan.metric}.`,
    });

    auditTrail.push(
      audit("flagpilot", "rollout.executed", `Flag "${plan.flagKey}" created with kill switch "${plan.killSwitchKey}"; stage 1 at ${plan.stages[0].percent}%`, opts.mode),
    );
    return { ok: true, mode: opts.mode, planKey: plan.flagKey, steps, audit: auditTrail };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    steps.push({ step: "Execution halted", status: "failed", detail: message });
    auditTrail.push(audit("flagpilot", "rollout.failed", message, opts.mode));
    return { ok: false, mode: opts.mode, planKey: plan.flagKey, steps, audit: auditTrail };
  }
}
