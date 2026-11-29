import { NextResponse } from "next/server";
import { explainFlags } from "@/lib/flagpilot/janitor";
import { getMode, listFlags } from "@/lib/flagpilot/server";

export async function POST(req: Request) {
  const { identityKey, traits } = (await req.json()) as {
    identityKey?: string;
    traits?: Record<string, string>;
  };
  if (!identityKey?.trim()) {
    return NextResponse.json({ error: "identityKey is required" }, { status: 400 });
  }
  const { mode, flags } = await listFlags();
  return NextResponse.json({
    mode,
    ...explainFlags(identityKey.trim(), traits ?? {}, flags),
    note:
      "Variant assignment is a simulated evaluation: the same identity always " +
      "lands in the same bucket, mirroring how Flagsmith splits multivariate traffic. " +
      "With live Flagsmith, the SDK evaluates this server-side.",
  });
}
