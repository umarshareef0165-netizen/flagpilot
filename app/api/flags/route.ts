import { NextResponse } from "next/server";
import { listFlags, liveSetupHint } from "@/lib/flagpilot/server";

export async function GET() {
  try {
    const { mode, flags } = await listFlags();
    return NextResponse.json({ mode, flags, hint: mode === "DEMO" ? liveSetupHint() : undefined });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 502 },
    );
  }
}
