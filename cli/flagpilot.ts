// FlagPilot CLI — the same agent engine as the web app, for the terminal.
// Usage:
//   npm run cli -- plan "Roll out the new AI checkout to paying users, 10% then 50%"
//   npm run cli -- plan "..." --execute --approve --by umar     (runs it in Flagsmith)
//   npm run cli -- plan "..." --dry-run                         (shows the steps, changes nothing)
//   npm run cli -- flags                                        (list flags)
//   npm run cli -- janitor                                      (stale-flag report)
//   npm run cli -- explain user_42                             (which flags does this user see?)
//
// LIVE mode needs FLAGSMITH_API_TOKEN + FLAGSMITH_PROJECT_ID in the
// environment (or a .env file). Without them the CLI runs in DEMO mode
// against the seeded in-memory store and says so on every command.

import { FlagsmithClient, configFromEnv } from "../lib/flagpilot/flagsmith";
import { demoStore } from "../lib/flagpilot/mock";
import { enrichWithGemini, planRollout } from "../lib/flagpilot/planner";
import { executePlan } from "../lib/flagpilot/executor";
import { explainFlags, findStaleFlags } from "../lib/flagpilot/janitor";

const args = process.argv.slice(2);
const cmd = args[0];
const rest = args.filter((a) => !a.startsWith("--"));
const has = (f: string) => args.includes(f);
const val = (f: string) => {
  const i = args.indexOf(f);
  return i >= 0 && args[i + 1] ? args[i + 1] : undefined;
};

async function main() {
  const cfg = configFromEnv(process.env);
  const mode = cfg ? "LIVE" : "DEMO";
  const client = cfg ? new FlagsmithClient(cfg) : null;
  console.log(`FlagPilot — mode: ${mode}${mode === "DEMO" ? " (set FLAGSMITH_API_TOKEN + FLAGSMITH_PROJECT_ID for live Flagsmith)" : ""}`);

  if (cmd === "plan") {
    const request = rest.slice(1).join(" ");
    if (!request) throw new Error('Usage: flagpilot plan "<feature request>"');
    let plan = planRollout(request);
    const enriched = await enrichWithGemini(plan, process.env.GEMINI_API_KEY);
    if (enriched) plan = enriched;
    console.log(JSON.stringify(plan, null, 2));
    if (has("--execute")) {
      if (!has("--approve")) throw new Error("Refused: --execute needs --approve (a human must approve the change).");
      const result = await executePlan(
        plan,
        { approved: true, approvedBy: val("--by") || "cli user" },
        { mode, client: client ?? undefined, dryRun: has("--dry-run") },
      );
      console.log(JSON.stringify(result, null, 2));
    } else if (has("--dry-run")) {
      const result = await executePlan(plan, { approved: true, approvedBy: "cli user" }, { mode, client: client ?? undefined, dryRun: true });
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log("\nPlan only — nothing was changed. Re-run with --execute --approve to run it.");
    }
    return;
  }

  if (cmd === "flags") {
    const flags = client ? await client.listFlags() : demoStore.list();
    for (const f of flags) console.log(`${f.enabled ? "ON " : "OFF"} ${f.name} (${f.type}) — ${f.description}`);
    return;
  }

  if (cmd === "janitor") {
    const flags = client ? await client.listFlags() : demoStore.list();
    const stale = findStaleFlags(flags);
    if (!stale.length) { console.log("No stale flags found."); return; }
    for (const s of stale) {
      console.log(`\nSTALE: ${s.flag.name}\n  ${s.reasons.join("\n  ")}\n  ${s.recommendation}`);
      for (const c of s.removalChecklist) console.log(`  - ${c}`);
    }
    return;
  }

  if (cmd === "explain") {
    const identity = rest[1];
    if (!identity) throw new Error("Usage: flagpilot explain <identityKey>");
    const flags = client ? await client.listFlags() : demoStore.list();
    console.log(JSON.stringify(explainFlags(identity, {}, flags), null, 2));
    return;
  }

  console.log("Usage: flagpilot <plan|flags|janitor|explain> [args] [--execute --approve] [--dry-run]");
  process.exit(1);
}

main().catch((err) => {
  console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
