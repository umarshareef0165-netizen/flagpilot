import { describe, expect, it } from "vitest";
import { executePlan } from "../flagpilot/executor";
import { demoStore } from "../flagpilot/mock";
import { planRollout } from "../flagpilot/planner";

describe("executePlan — the approval gate", () => {
  it("refuses to run without human approval", async () => {
    const plan = planRollout("Roll out the new search");
    await expect(executePlan(plan, { approved: false, approvedBy: "umar" })).rejects.toThrow("Refused");
    expect(demoStore.list().some((f) => f.name === plan.flagKey)).toBe(false);
  });

  it("creates the flag + kill switch in demo mode when approved", async () => {
    demoStore.reset();
    const plan = planRollout("Roll out the new AI summary to beta testers");
    const result = await executePlan(plan, { approved: true, approvedBy: "umar", note: "demo approval" }, { mode: "DEMO" });
    expect(result.ok).toBe(true);
    expect(result.mode).toBe("DEMO");
    expect(result.steps.filter((s) => s.status === "done").length).toBe(3);
    const names = demoStore.list().map((f) => f.name);
    expect(names).toContain(plan.flagKey);
    expect(names).toContain(plan.killSwitchKey);
    expect(result.audit[0].actor).toBe("umar");
    expect(result.audit[0].mode).toBe("DEMO");
  });

  it("dry-run lists steps and mutates nothing", async () => {
    demoStore.reset();
    const before = demoStore.list().length;
    const plan = planRollout("Roll out the new search");
    const result = await executePlan(plan, { approved: true, approvedBy: "umar" }, { mode: "DEMO", dryRun: true });
    expect(result.ok).toBe(true);
    expect(result.steps.every((s) => s.status === "skipped")).toBe(true);
    expect(demoStore.list().length).toBe(before);
  });
});
