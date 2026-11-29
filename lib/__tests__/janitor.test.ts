import { describe, expect, it } from "vitest";
import { explainFlags, findStaleFlags, hashVariant } from "../flagpilot/janitor";
import { demoStore } from "../flagpilot/mock";
import type { FlagSummary } from "../flagpilot/types";

const flag = (over: Partial<FlagSummary>): FlagSummary => ({
  id: 1, name: "x", description: "", type: "FLAG", enabled: false,
  createdDate: new Date(Date.now() - 120 * 24 * 3600 * 1000).toISOString(), ...over,
});

describe("findStaleFlags", () => {
  it("flags disabled + 120-day-old flags as stale", () => {
    const reports = findStaleFlags([flag({ name: "legacy_dark_mode_v1" })]);
    expect(reports).toHaveLength(1);
    expect(reports[0].reasons.length).toBeGreaterThanOrEqual(2);
    expect(reports[0].removalChecklist.length).toBe(4);
  });

  it("does not flag a live, enabled flag", () => {
    const reports = findStaleFlags([
      flag({ name: "new_checkout", enabled: true, createdDate: new Date().toISOString() }),
    ]);
    expect(reports).toHaveLength(0);
  });

  it("finds the two seeded stale flags in the demo store", () => {
    demoStore.reset();
    const reports = findStaleFlags(demoStore.list());
    const names = reports.map((r) => r.flag.name);
    expect(names).toContain("legacy_dark_mode_v1");
    expect(names).toContain("christmas_banner_2024");
    expect(names).not.toContain("new_checkout");
  });
});

describe("explainFlags / hashVariant", () => {
  it("is deterministic for the same identity", () => {
    const a = hashVariant("user_42", "new_checkout", [
      { key: "control", allocation: 50 },
      { key: "one_page", allocation: 50 },
    ]);
    const b = hashVariant("user_42", "new_checkout", [
      { key: "control", allocation: 50 },
      { key: "one_page", allocation: 50 },
    ]);
    expect(a).toBe(b);
    expect(["control", "one_page"]).toContain(a);
  });

  it("explains OFF flags and multivariate buckets", () => {
    demoStore.reset();
    const out = explainFlags("user_42", { plan: "pro" }, demoStore.list());
    const checkout = out.flags.find((f) => f.key === "new_checkout");
    expect(checkout?.enabled).toBe(true);
    expect(["control", "one_page"]).toContain(checkout?.variant);
    const legacy = out.flags.find((f) => f.key === "legacy_dark_mode_v1");
    expect(legacy?.enabled).toBe(false);
    expect(legacy?.variant).toBeNull();
  });
});
