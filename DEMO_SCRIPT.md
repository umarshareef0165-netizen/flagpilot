# FlagPilot — demo video script (90 seconds)

Record a screen capture with voiceover. No facecam needed. Keep each shot
under ~15 seconds. The demo runs in DEMO mode (badge visible) — say so
out loud; do not claim live Flagsmith until the token is connected.

## 0:00–0:10 — The problem (show the landing page)
> "Shipping a feature is easy. Shipping it safely isn't. You have to create
> the flag, pick the variants, choose who sees it, stage the rollout, arm a
> kill switch — and then remember to delete the flag afterwards. FlagPilot
> does all of that from one sentence."

## 0:10–0:35 — The planner (type the example, click Draft)
Type: **"Roll out the new AI checkout summary to paying users first, 10% then 50%"**
Click **Draft rollout plan**.
> "The agent reads the request and drafts the whole rollout: the flag,
> the segment — paying customers — the stages, 10 then 50 percent, the
> metric, checkout completed, and a kill switch for instant rollback."

Point at the kill-switch row and the hypothesis.

## 0:35–0:55 — The approval gate (click Dry run, then Approve & execute)
Click **Dry run** first, show the steps.
> "Nothing happens until a human approves it. Dry run shows the exact steps.
> Approve — and the agent creates the flag and its kill switch in Flagsmith,
> arms stage one, and logs who approved it."
Click **Approve & execute**. Show the execution result and the new flag in
the flags table.

## 0:55–1:10 — The janitor
Scroll to **Stale-flag janitor**.
> "Flags pile up. The janitor finds the dead ones — this legacy dark-mode
> flag has been off for 120 days — and proposes removal with a checklist.
> Archiving needs approval too."

## 1:10–1:25 — The explainer
Scroll to **Which flags does a user see?**, identity `user_42`, click Explain.
Change to `user_7`, click again — the multivariate bucket changes.
> "And it can explain, for any user, exactly which flags they see and why."

## 1:25–1:30 — Close (back to top, show the DEMO badge)
> "FlagPilot: one sentence in, a safe Flagsmith rollout out — with a human
> in charge at every step. Built for Toggle Wars, Track 2."

## Recording notes
- Record at 1080p, browser zoom 100%, dark mode as-is.
- Do the dry run BEFORE the real approval so the video shows both.
- If live Flagsmith is connected by recording time, say "LIVE" and show the
  real flag appearing in the Flagsmith dashboard as a second shot; otherwise
  say "demo mode — connect a free Flagsmith account in two minutes" and move on.
