import { NextResponse } from "next/server";
import { enrichWithGemini, planRollout } from "@/lib/flagpilot/planner";
import { getMode } from "@/lib/flagpilot/server";

export async function POST(req: Request) {
  try {
    const { request } = (await req.json()) as { request?: string };
    if (!request?.trim()) {
      return NextResponse.json({ error: "request must be a non-empty string" }, { status: 400 });
    }
    let plan = planRollout(request);
    const enriched = await enrichWithGemini(plan, process.env.GEMINI_API_KEY);
    if (enriched) plan = enriched;
    return NextResponse.json({ mode: getMode(), plan });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 400 });
  }
}
