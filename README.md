# FlagPilot — an AI rollout agent for Flagsmith

**Toggle Wars 2026 · Track 02: AI Agents & Feature Flags ($1,000)**
Built solo by Umar Shareef. Live demo: https://flagpilot-qgbei58bd-umarshareef0165-7088s-projects.vercel.app (verified public; runs in labelled DEMO mode until a Flagsmith token is connected — see below).

## The problem

Shipping a feature is easy. Shipping it **safely** is not: a developer has to
create the flag, pick the variants, choose the segment, stage the rollout,
arm a kill switch, decide what success looks like — and then remember to clean
the flag up afterwards. Most teams either skip the flag (and ship blind) or
leave dead flags rotting in the codebase forever.

## What FlagPilot does

Paste a plain-English feature request and FlagPilot — an AI agent that works
with Flagsmith — does the whole rollout job for you, in four tools:

1. **Rollout planner** — turns the request into a complete rollout plan:
   flag key, boolean or **multivariate** variants with traffic splits, target
   segment (+ the Flagsmith trait rule), staged rollout (e.g. 10% → 50% →
   100%) with a gate at every stage, a **kill-switch flag**, the experiment
   metric, the hypothesis, the risks, and the rollback steps.
2. **Approval-gated execution** — the plan is inert until a human approves
   it. On approval the agent creates the flag **and** its kill switch in
   Flagsmith via the real REST API, arms stage 1, and writes an audit entry
   (who approved, what ran, when). It never auto-ramps to later stages — each
   stage is a new human decision.
3. **Stale-flag janitor** — finds flags that are OFF and old, or look
   legacy/seasonal, and proposes removal with a code-cleanup checklist.
   Archiving is approval-gated too.
4. **"Which flags do I see?" explainer** — given an identity key, explains
   every flag that user sees and why (including which multivariate bucket
   they hash into).

The planner is **deterministic by design** (transparent rules, same request →
same plan, fully testable). An optional Gemini pass may enrich the hypothesis
wording; Gemini is often 503/timeout, so the agent never depends on it — if
Gemini fails, the deterministic plan stands and is labelled as such.

A terminal CLI ships the same engine: `npm run cli -- plan "..." --execute --approve --by umar`.

## How each brief requirement is met

| Official requirement / judging criterion | Where it lives |
|---|---|
| **Flagsmith is a core part of the project** (general scorecard #1) | Every tool runs through the Flagsmith REST API (`lib/flagpilot/flagsmith.ts`): `POST /projects/{id}/features/`, `GET …/features/`, `DELETE …/features/{id}/`, `GET /environments/`. No flag logic exists outside Flagsmith. |
| **Track 02: agent works with Flagsmith via CLI, API or MCP** | Via the **REST API** (client above) **and** a CLI (`cli/flagpilot.ts`: `plan`, `flags`, `janitor`, `explain`). MCP: the same API token works with the official Flagsmith MCP server — see `docs.flagsmith.com`. |
| **Saves real time** (Track 02) | One sentence in → a complete, safe rollout plan + executed flags in under a minute. The 20-minute manual flag-setup dance becomes a 30-second review. |
| **A human approves changes** (Track 02) | `executePlan()` throws without `approval.approved === true` (`lib/flagpilot/executor.ts`); the dashboard's Execute button *is* the approval; the janitor's archive needs `approved: true`; the CLI needs `--execute --approve`. Every action lands in an audit trail. |
| **Clear output** (Track 02) | Plan cards show flag, variants, stages, metric, kill switch, risks, rollback in plain language; execution returns per-step status; the janitor returns reasons + a removal checklist. |
| **Impact** (scorecard #2) | Solves flag debt + unsafe rollouts — the two things every team with feature flags actually struggles with. |
| **Creativity** (scorecard #3) | One agent, four jobs (plan → execute → clean up → explain) around a single approval-gated core, instead of a single-purpose demo. |
| **Demo video** (scorecard #4) | Script in `DEMO_SCRIPT.md` (90 seconds). Recording is the author's step. |

## Try it

1. Open the live demo and try: *"Roll out the new AI checkout summary to paying users first, 10% then 50%"* → **Draft rollout plan** → **Dry run** → **Approve & execute**.
2. Check the **Stale-flag janitor** — it finds `legacy_dark_mode_v1` and `christmas_banner_2024`.
3. Check **Which flags does a user see?** with identity `user_42`, then try `user_7` — the multivariate bucket changes.

## Connect live Flagsmith in 2 minutes

The deployed demo runs in **DEMO mode** (seeded flags, every result labelled
DEMO) until a Flagsmith account is connected. Nothing is faked: the demo
store mirrors the real Flagsmith shapes, and the app says DEMO everywhere.

1. Create a free account at https://app.flagsmith.com and make a project.
2. In the dashboard go to **Settings → API tokens** → create a token.
   Copy the **project ID** from the project URL (`/project/<id>/...`).
3. In Vercel (Project → Settings → Environment Variables) set:
   - `FLAGSMITH_API_TOKEN` = the token
   - `FLAGSMITH_PROJECT_ID` = the project id
   - `FLAGSMITH_API_URL` = `https://api.flagsmith.com/api/v1` (default)
   - optional `FLAGSMITH_ENVIRONMENT_KEY` = an environment key
   - optional `GEMINI_API_KEY` = Gemini key for plan enrichment
4. Redeploy. The badge flips to **● LIVE** and the same buttons now create
   real flags in your Flagsmith project.

Self-hosted Flagsmith works too — point `FLAGSMITH_API_URL` at your instance
(e.g. `https://flagsmith.example.com/api/v1`).

## Run it locally

```bash
npm install
npm test          # 23 tests — planner, executor approval gate, janitor, Flagsmith client
npm run dev       # http://localhost:3000
npm run cli -- plan "A/B test the old vs new signup form for new users" --dry-run
npm run cli -- janitor
npm run cli -- explain user_42
```

## Tests

`npm test` — 23 tests, all passing:

- **planner** — staged defaults, A/B → multivariate 50/50, explicit
  percentages as stages, allocations always sum to 100, Gemini 503 fallback.
- **executor** — refuses without approval, creates flag + kill switch when
  approved, dry-run mutates nothing.
- **janitor** — stale detection, seeded demo flags, deterministic variant
  hashing, explainer output.
- **flagsmith client** — contract-tested against the real Flagsmith API
  shapes (paginated list envelope, create with multivariate options, 401
  surfacing, 204 delete) with a mock fetch, since no live account existed
  at build time.

## Honest limits

- **Live Flagsmith is not connected yet** — no account/token existed when
  this was built (Docker was unavailable in the build VM, so no local
  self-hosted instance either). The client is contract-tested, not
  live-tested; the 2-minute step above is all that stands between DEMO and
  LIVE. The app never claims otherwise.
- **No real LLM reasoning** — the planner is rule-based and deterministic;
  Gemini is an optional wording pass only. That is deliberate: it makes the
  agent testable and immune to Gemini outages.
- **Variant explanation is simulated** — the bucket hash mirrors how
  Flagsmith splits multivariate traffic; with live Flagsmith the SDK
  evaluates server-side.

## Stack

Next.js 14 + TypeScript + React, Flagsmith REST API, Vitest. Deployed on Vercel.
