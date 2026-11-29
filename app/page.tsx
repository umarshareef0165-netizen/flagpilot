"use client";

import { useEffect, useState } from "react";
import type { ExecutionResult, FlagSummary, RolloutPlan, StaleFlagReport } from "@/lib/flagpilot/types";

const EXAMPLES = [
  "Roll out the new AI checkout summary to paying users first, 10% then 50%",
  "A/B test the old vs new signup form for new users",
  "Ship the new dashboard to beta testers, cautious rollout",
];

type Mode = "LIVE" | "DEMO";

export default function Home() {
  const [mode, setMode] = useState<Mode>("DEMO");
  const [hint, setHint] = useState("");
  const [flags, setFlags] = useState<FlagSummary[]>([]);
  const [request, setRequest] = useState(EXAMPLES[0]);
  const [plan, setPlan] = useState<RolloutPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ExecutionResult | null>(null);
  const [stale, setStale] = useState<StaleFlagReport[]>([]);
  const [identity, setIdentity] = useState("user_42");
  const [explain, setExplain] = useState<{ key: string; enabled: boolean; variant: string | null; reason: string }[] | null>(null);
  const [error, setError] = useState("");

  async function loadFlags() {
    const r = await fetch("/api/flags");
    const d = await r.json();
    setMode(d.mode);
    setFlags(d.flags ?? []);
    setHint(d.hint ?? "");
  }

  useEffect(() => {
    loadFlags();
    fetch("/api/janitor").then((r) => r.json()).then((d) => setStale(d.stale ?? [])).catch(() => {});
  }, []);

  async function makePlan() {
    setBusy(true); setError(""); setResult(null);
    try {
      const r = await fetch("/api/plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ request }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Planning failed");
      setPlan(d.plan);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  }

  async function execute(dryRun: boolean) {
    if (!plan) return;
    setBusy(true); setError("");
    try {
      const r = await fetch("/api/execute", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan, approvedBy: "dashboard user", dryRun }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Execution failed");
      setResult(d);
      loadFlags();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  }

  async function explainUser() {
    const r = await fetch("/api/explain", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ identityKey: identity, traits: { plan: "pro" } }) });
    const d = await r.json();
    setExplain(d.flags ?? []);
  }

  async function archiveFlag(id: number, name: string) {
    if (!confirm(`Archive flag "${name}"? This is the approval-gated removal — the code references in the checklist must be deleted separately.`)) return;
    const r = await fetch("/api/janitor", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ featureId: id, approved: true, approvedBy: "dashboard user" }) });
    const d = await r.json();
    if (!r.ok) { setError(d.error || "Archive failed"); return; }
    loadFlags();
    fetch("/api/janitor").then((x) => x.json()).then((y) => setStale(y.stale ?? []));
  }

  return (
    <main className="wrap">
      <header>
        <h1>FlagPilot</h1>
        <p>
          An AI rollout agent for Flagsmith. Describe a feature in plain English and the agent
          plans a safe staged rollout — flag, variants, segment, kill switch, experiment metric —
          and <strong>does nothing</strong> until a human approves it.
        </p>
        <div className="row">
          <span className={`badge ${mode === "LIVE" ? "live" : "demo"}`}>{mode === "LIVE" ? "● LIVE — connected to Flagsmith" : "● DEMO — no live Flagsmith connected"}</span>
        </div>
        {mode === "DEMO" && hint && <div className="notice">{hint} The flags below are seeded demo data so every tool can be tried end-to-end.</div>}
      </header>

      <section className="card">
        <h2>1 · Rollout planner</h2>
        <p className="sub">Paste a feature request. The agent drafts the flag, the variants, the rollout stages and the rollback — then waits for your approval.</p>
        <textarea value={request} onChange={(e) => setRequest(e.target.value)} />
        <div className="examples">Try: {EXAMPLES.map((ex, i) => (
          <span key={ex}><button onClick={() => setRequest(ex)}>{i === 0 ? "paying users" : i === 1 ? "A/B signup form" : "cautious beta"}</button>{i < 2 ? " · " : ""}</span>
        ))}</div>
        <div className="row"><button onClick={makePlan} disabled={busy || !request.trim()}>{busy ? "Planning…" : "Draft rollout plan"}</button></div>
        {error && <p style={{ color: "#f87171" }}>{error}</p>}
        {plan && (
          <div>
            <dl className="kv">
              <dt>Flag key</dt><dd><code>{plan.flagKey}</code> ({plan.type})</dd>
              <dt>Segment</dt><dd>{plan.segment} — <code>{plan.segmentRule}</code></dd>
              <dt>Variants</dt><dd>{plan.variants.map((v) => `${v.key} ${v.allocation}%`).join(" · ")}</dd>
              <dt>Stages</dt><dd>{plan.stages.map((s) => `${s.percent}%`).join(" → ")}</dd>
              <dt>Metric</dt><dd><code>{plan.metric}</code></dd>
              <dt>Kill switch</dt><dd><code>{plan.killSwitchKey}</code></dd>
              <dt>Hypothesis</dt><dd>{plan.hypothesis}</dd>
              <dt>Engine</dt><dd>{plan.llmEnriched ? "Gemini-enriched plan" : "Deterministic plan (no LLM needed — Gemini was unavailable or unset)"}</dd>
            </dl>
            <p className="sub">Rollback: {plan.rollback.join(" ")}</p>
            <div className="row">
              <button onClick={() => execute(false)} disabled={busy}>✓ Approve &amp; execute in Flagsmith</button>
              <button className="secondary" onClick={() => execute(true)} disabled={busy}>Dry run (show the steps, change nothing)</button>
            </div>
            {result && (
              <div>
                <h3 style={{ marginTop: 16 }}>Execution result — {result.mode}</h3>
                <pre>{JSON.stringify(result.steps, null, 2)}</pre>
                <p className="muted">Audit: {result.audit.map((a) => `${a.action} by ${a.actor}`).join(" · ")}</p>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="card">
        <h2>2 · Flags in this project</h2>
        <p className="sub">{mode === "DEMO" ? "Seeded demo flags — connect live Flagsmith to see your real project." : "Live flags from your Flagsmith project."}</p>
        <table>
          <thead><tr><th>Flag</th><th>Type</th><th>Status</th><th>Created</th></tr></thead>
          <tbody>
            {flags.map((f) => (
              <tr key={f.id}>
                <td><code>{f.name}</code><br /><span className="muted">{f.description}</span></td>
                <td>{f.type}</td>
                <td><span className={`pill ${f.enabled ? "on" : "off"}`}>{f.enabled ? "ON" : "OFF"}</span></td>
                <td>{f.createdDate?.slice(0, 10)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2>3 · Stale-flag janitor</h2>
        <p className="sub">The agent finds flags that are OFF and old or look legacy/seasonal, and proposes removal with a checklist. Archiving needs your explicit approval.</p>
        {stale.length === 0 && <p className="muted">No stale flags found.</p>}
        {stale.map((s) => (
          <div key={s.flag.id} style={{ borderTop: "1px solid #1f2937", paddingTop: 12, marginTop: 12 }}>
            <strong><code>{s.flag.name}</code></strong>
            <ul className="tight">{s.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
            <p className="muted">{s.recommendation}</p>
            <ul className="tight">{s.removalChecklist.map((c, i) => <li key={i}>{c}</li>)}</ul>
            <div className="row"><button className="danger" onClick={() => archiveFlag(s.flag.id, s.flag.name)}>Approve archive in Flagsmith</button></div>
          </div>
        ))}
      </section>

      <section className="card">
        <h2>4 · Which flags does a user see?</h2>
        <p className="sub">The bot that explains which flags a user sees (official Track 02 idea). Enter an identity key and the agent explains every flag for that user.</p>
        <div className="row">
          <input type="text" value={identity} onChange={(e) => setIdentity(e.target.value)} style={{ maxWidth: 260 }} placeholder="user_42" />
          <button className="secondary" onClick={explainUser}>Explain flags for this user</button>
        </div>
        {explain && (
          <table style={{ marginTop: 12 }}>
            <thead><tr><th>Flag</th><th>Sees</th><th>Why</th></tr></thead>
            <tbody>
              {explain.map((f) => (
                <tr key={f.key}><td><code>{f.key}</code></td><td>{f.enabled ? (f.variant ?? "on") : "off"}</td><td>{f.reason}</td></tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="muted">Variant assignment is a simulated evaluation — the same identity always lands in the same bucket, mirroring how Flagsmith splits multivariate traffic. With live Flagsmith the SDK evaluates this server-side.</p>
      </section>

      <footer>
        FlagPilot · Toggle Wars 2026, Track 02 (AI Agents &amp; Feature Flags) · Built solo by Umar Shareef.
        Flagsmith is a core dependency: every rollout, archive and explanation runs through the Flagsmith REST API (or the labelled demo store when no token is configured). Source and setup: see the GitHub README.
      </footer>
    </main>
  );
}
