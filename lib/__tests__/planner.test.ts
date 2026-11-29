import { describe, expect, it } from "vitest";
import { enrichWithGemini, planRollout, slugify } from "../flagpilot/planner";

describe("slugify", () => {
  it("makes a clean snake_case key", () => {
    expect(slugify("New AI Checkout Summary!")).toBe("new_ai_checkout_summary");
  });
  it("never returns empty", () => {
    expect(slugify("!!!")).toBe("feature_flag");
  });
});

describe("planRollout", () => {
  it("rejects an empty request", () => {
    expect(() => planRollout("   ")).toThrow("must not be empty");
  });

  it("builds a safe staged default plan", () => {
    const plan = planRollout("Roll out the new AI checkout summary to paying users first", {
      now: new Date("2026-11-29T00:00:00Z"),
    });
    expect(plan.flagKey).toContain("checkout");
    expect(plan.segment).toBe("Paying customers");
    expect(plan.metric).toBe("checkout_completed");
    expect(plan.stages[0].percent).toBe(10);
    expect(plan.stages[plan.stages.length - 1].percent).toBe(100);
    expect(plan.killSwitchKey).toBe(`${plan.flagKey}_kill_switch`);
    expect(plan.rollback.length).toBeGreaterThan(0);
    expect(plan.llmEnriched).toBe(false);
  });

  it("detects an A/B request as multivariate 50/50", () => {
    const plan = planRollout("A/B test the old vs new signup form for new users");
    expect(plan.type).toBe("MULTIVARIATE");
    expect(plan.variants).toEqual([
      { key: "control", label: "Current version", allocation: 50 },
      { key: "treatment", label: "New version", allocation: 50 },
    ]);
    expect(plan.segment).toMatch(/New users/);
    expect(plan.metric).toBe("signup_completed");
  });

  it("honours explicit percentages as stages", () => {
    const plan = planRollout("Roll out dark mode to beta testers, 5% then 25% then 100%");
    expect(plan.stages.map((s) => s.percent)).toEqual([5, 25, 100]);
    expect(plan.segment).toBe("Beta testers");
  });

  it("variant allocations always sum to 100", () => {
    for (const req of [
      "A/B test two designs of the landing page headline",
      "Roll out three options for the pricing page",
      "Ship the new dashboard to everyone",
    ]) {
      const plan = planRollout(req);
      const sum = plan.variants.reduce((a, v) => a + v.allocation, 0);
      expect(sum).toBe(100);
    }
  });

  it("Gemini enrichment falls back silently when the key is missing", async () => {
    const plan = planRollout("Roll out the new search");
    await expect(enrichWithGemini(plan, undefined)).resolves.toBeNull();
  });

  it("Gemini enrichment falls back silently on a 503", async () => {
    const plan = planRollout("Roll out the new search");
    const failingFetch = (async () => new Response("overloaded", { status: 503 })) as unknown as typeof fetch;
    await expect(enrichWithGemini(plan, "fake-key", failingFetch)).resolves.toBeNull();
  });
});
