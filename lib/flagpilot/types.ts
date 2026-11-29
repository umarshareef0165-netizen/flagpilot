// Shared types for FlagPilot — the Toggle Wars Track 02 agent.

export type FlagType = "FLAG" | "MULTIVARIATE" | "REMOTE_CONFIG";

export interface Variant {
  /** Variant key, e.g. "control" / "new_checkout". */
  key: string;
  /** Human label shown in the plan and the dashboard. */
  label: string;
  /** Traffic share in percent; variants must sum to 100. */
  allocation: number;
  /** Remote-config value carried by the variant (optional). */
  value?: string;
}

export interface RolloutStage {
  /** Percent of the target segment that sees the treatment at this stage. */
  percent: number;
  /** What must be true before moving to the next stage. */
  gate: string;
}

export interface RolloutPlan {
  request: string;
  flagKey: string;
  flagName: string;
  description: string;
  type: FlagType;
  variants: Variant[];
  /** Segment the rollout targets, in plain English + a Flagsmith rule hint. */
  segment: string;
  segmentRule: string;
  stages: RolloutStage[];
  killSwitchKey: string;
  /** Event that counts as success for the experiment. */
  metric: string;
  hypothesis: string;
  risks: string[];
  rollback: string[];
  /** True when an LLM enriched the plan; false = fully deterministic. */
  llmEnriched: boolean;
  createdAt: string;
}

export interface FlagSummary {
  id: number;
  name: string;
  description: string;
  type: string;
  enabled: boolean;
  createdDate: string;
  /** Multivariate values as stored on the flag (if any). */
  multivariateOptions?: { id: number; value: string; defaultPercentageAllocation?: number }[];
}

export interface AuditEntry {
  at: string;
  actor: string;
  action: string;
  detail: string;
  mode: "LIVE" | "DEMO";
}

export interface ExecutionResult {
  ok: boolean;
  mode: "LIVE" | "DEMO";
  planKey: string;
  steps: { step: string; status: "done" | "skipped" | "failed"; detail: string }[];
  audit: AuditEntry[];
}

export interface StaleFlagReport {
  flag: FlagSummary;
  reasons: string[];
  recommendation: string;
  removalChecklist: string[];
}

export interface ExplainResult {
  identityKey: string;
  traits: Record<string, string>;
  flags: {
    key: string;
    enabled: boolean;
    variant: string | null;
    reason: string;
  }[];
}
