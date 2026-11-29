// Server-side bridge: decides LIVE vs DEMO mode from env vars and exposes
// one shared flags source for the API routes and the UI.
import { FlagsmithClient, configFromEnv } from "./flagsmith";
import { demoStore } from "./mock";
import type { FlagSummary } from "./types";

export type Mode = "LIVE" | "DEMO";

export function getMode(): Mode {
  return configFromEnv(process.env) ? "LIVE" : "DEMO";
}

export function getClient(): FlagsmithClient | null {
  const cfg = configFromEnv(process.env);
  return cfg ? new FlagsmithClient(cfg) : null;
}

export async function listFlags(): Promise<{ mode: Mode; flags: FlagSummary[] }> {
  const client = getClient();
  if (client) return { mode: "LIVE", flags: await client.listFlags() };
  return { mode: "DEMO", flags: demoStore.list() };
}

export function liveSetupHint(): string {
  return (
    "Live Flagsmith is not connected. Set FLAGSMITH_API_TOKEN and " +
    "FLAGSMITH_PROJECT_ID (see README, 'Connect live Flagsmith in 2 minutes') " +
    "and redeploy. Until then every result below is labelled DEMO."
  );
}
