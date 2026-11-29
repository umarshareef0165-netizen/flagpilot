import { NextResponse } from "next/server";
import { findStaleFlags } from "@/lib/flagpilot/janitor";
import { getClient, getMode, listFlags } from "@/lib/flagpilot/server";

export async function GET() {
  const { mode, flags } = await listFlags();
  return NextResponse.json({ mode, stale: findStaleFlags(flags) });
}

export async function POST(req: Request) {
  // Approval-gated archive: body { featureId, approvedBy }. Never runs
  // without the explicit approval flag in the request.
  const { featureId, approvedBy, approved } = (await req.json()) as {
    featureId?: number;
    approvedBy?: string;
    approved?: boolean;
  };
  if (!approved || typeof featureId !== "number") {
    return NextResponse.json(
      { error: "Refused: archiving a flag needs explicit approval (approved: true) and a featureId." },
      { status: 403 },
    );
  }
  const mode = getMode();
  const client = getClient();
  if (mode === "LIVE" && client) {
    await client.deleteFlag(featureId);
  } else {
    const { demoStore } = await import("@/lib/flagpilot/mock");
    if (!demoStore.delete(featureId)) {
      return NextResponse.json({ error: `No flag with id ${featureId} in the demo store.` }, { status: 404 });
    }
  }
  return NextResponse.json({
    ok: true,
    mode,
    archived: featureId,
    by: approvedBy || "dashboard user",
    note: "Flag archived. Remove its code references using the checklist from the janitor report, then ship.",
  });
}
