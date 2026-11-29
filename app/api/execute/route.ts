import { NextResponse } from "next/server";
import { executePlan } from "@/lib/flagpilot/executor";
import { getClient, getMode } from "@/lib/flagpilot/server";
import type { RolloutPlan } from "@/lib/flagpilot/types";

export async function POST(req: Request) {
  try {
    const { plan, approvedBy, note, dryRun } = (await req.json()) as {
      plan: RolloutPlan;
      approvedBy?: string;
      note?: string;
      dryRun?: boolean;
    };
    if (!plan?.flagKey) {
      return NextResponse.json({ error: "a rollout plan is required" }, { status: 400 });
    }
    const mode = getMode();
    const result = await executePlan(
      plan,
      { approved: true, approvedBy: approvedBy || "dashboard user", note },
      { mode, client: getClient() ?? undefined, dryRun: Boolean(dryRun) },
    );
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 400 });
  }
}
