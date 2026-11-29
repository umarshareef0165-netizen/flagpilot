// In-memory mock Flagsmith store — used ONLY when no FLAGSMITH_API_TOKEN is
// configured. Every response from it is labelled DEMO in the UI, the CLI and
// the API, and the README says so. It mirrors the real Flagsmith shapes
// (same flag fields) so the planner/executor/janitor logic is identical in
// both modes; only the transport differs. Nothing here pretends to be live.

import type { FlagSummary } from "./types";

const now = new Date().toISOString();
const old = new Date(Date.now() - 120 * 24 * 3600 * 1000).toISOString();
const mid = new Date(Date.now() - 45 * 24 * 3600 * 1000).toISOString();

function seed(): FlagSummary[] {
  return [
    {
      id: 1, name: "new_checkout", description: "Redesigned checkout flow (multivariate A/B).",
      type: "MULTIVARIATE", enabled: true, createdDate: mid,
      multivariateOptions: [
        { id: 11, value: "control", defaultPercentageAllocation: 50 },
        { id: 12, value: "one_page", defaultPercentageAllocation: 50 },
      ],
    },
    {
      id: 2, name: "ai_support_replies", description: "AI-drafted support replies for agents.",
      type: "FLAG", enabled: true, createdDate: now,
    },
    {
      id: 3, name: "legacy_dark_mode_v1", description: "First dark-mode attempt, superseded by v2.",
      type: "FLAG", enabled: false, createdDate: old,
    },
    {
      id: 4, name: "christmas_banner_2024", description: "Seasonal banner, long finished.",
      type: "FLAG", enabled: false, createdDate: old,
    },
    {
      id: 5, name: "beta_search", description: "New search ranking for beta testers.",
      type: "FLAG", enabled: true, createdDate: mid,
    },
  ];
}

export class MockFlagsmithStore {
  private flags: FlagSummary[] = seed();
  private nextId = 100;

  list(): FlagSummary[] {
    return this.flags.map((f) => ({ ...f }));
  }

  create(input: { name: string; description: string; type: string; defaultEnabled: boolean }): FlagSummary {
    const flag: FlagSummary = {
      id: this.nextId++,
      name: input.name,
      description: input.description,
      type: input.type,
      enabled: input.defaultEnabled,
      createdDate: new Date().toISOString(),
    };
    this.flags.push(flag);
    return { ...flag };
  }

  delete(featureId: number): boolean {
    const before = this.flags.length;
    this.flags = this.flags.filter((f) => f.id !== featureId);
    return this.flags.length < before;
  }

  reset(): void {
    this.flags = seed();
    this.nextId = 100;
  }
}

/** One process-wide demo store so the UI, API routes and CLI share state. */
export const demoStore = new MockFlagsmithStore();
