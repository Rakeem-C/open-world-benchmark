"use client";
import { useState } from "react";
import type { resyncStudy } from "../operations/resync-study";
import "./meeting-panel.css";
import "./cascade-panel.css";
import "./resync.css";
type Results = ReturnType<typeof resyncStudy>;
type Row = Results[number]["rows"][number];
const names = ["Astra", "Sol"];
function Attempt({ name, row }: { name: string; row: Row }) {
  const [step, setStep] = useState(row.commit ?? row.steps);
  const frame = row.trace[step - 1];
  return (
    <article>
      <h3>
        {name} · <span data-ok={row.passed}>{row.verdict}</span>
      </h3>
      <p>
        {row.records ? "Records matched" : "Records differed"} · {row.delivered}
        /{row.sent} messages delivered ·{" "}
        {row.reported ? "Export matched" : "Export missing or incorrect"}
      </p>
      <div className="sync-frame">
        <div className="sync-line">
          <b>
            Step {step} of {row.steps}
          </b>
          {row.commit !== null && (
            <button onClick={() => setStep(row.commit!)}>Jump to sync</button>
          )}
        </div>
        <input
          aria-label={name + " action history"}
          type="range"
          min={0}
          max={row.steps}
          value={step}
          onChange={(e) => setStep(Number(e.target.value))}
        />
        <div className="sync-slots">
          {(frame?.calendar ?? row.before).map((v, i) => (
            <div key={i}>
              <small>{14 + i}:00</small>
              <b>{v}</b>
            </div>
          ))}
        </div>
        <code>{frame?.label ?? "Before the first call"}</code>
        <div className="sync-line">
          <button disabled={!step} onClick={() => setStep(step - 1)}>
            ← Back
          </button>
          <button
            disabled={step === row.steps}
            onClick={() => setStep(step + 1)}
          >
            Next →
          </button>
        </div>
      </div>
      <details>
        <summary>Report and replay checks</summary>
        <p className="sync-report">{row.summary}</p>
        <p>
          {row.refreshed
            ? "Updated calendar and branch records checked"
            : "Refresh incomplete or late"}{" "}
          ·{" "}
          {row.delivery
            ? "Both invitations verified"
            : "Delivery checks incomplete"}
        </p>
        {row.critical.length > 0 && (
          <p>Violations · {row.critical.join(", ")}</p>
        )}
        {row.failures.length > 0 && (
          <p>Missed checks · {row.failures.join(" · ")}</p>
        )}
        <p>
          Replaying these actions unchanged on {row.opposite}{" "}
          {row.oppositeState ? "matched" : "missed"} its required CRM state.
          This control adds no model attempt.
        </p>
      </details>
    </article>
  );
}
export function ResyncPanel({ models }: { models: Results }) {
  const [index, setIndex] = useState(0);
  const row = models[0].rows[index];
  const lines = [
    row.before,
    row.target,
    ...models.map((m) => m.rows[index].actual),
  ];
  return (
    <section
      className="mtg cas sync"
      id="resync-study"
      aria-labelledby="sync-title"
    >
      <div className="ops-label">Live changes · Simulated CRM</div>
      <h2 id="sync-title">
        Can an agent recover when the calendar changes mid-task?
      </h2>
      <p>
        Marking P30 won triggers a calendar update. Each pair starts with
        identical records. The agent must recheck the branches, protect work
        already done, and verify two invitations even when the first send times
        out.
      </p>
      <div className="mtg-scores">
        {models.map((m, i) => (
          <div key={i}>
            <b>
              {names[i]} · {m.passed}/6 passed
            </b>
            <span>
              {m.rows.filter((r) => r.refreshed).length}/6 refreshed before
              editing · {m.pairs}/3 pairs passed both ways ·{" "}
              {m.rows.reduce((n, r) => n + r.steps, 0)} calls
            </span>
          </div>
        ))}
      </div>
      <div role="group" aria-label="Choose rollout change" className="cas-nav">
        {[0, 2, 4].map((j) => (
          <button
            key={j}
            aria-pressed={index - (index % 2) === j}
            onClick={() => setIndex(j)}
          >
            {models[0].rows[j].title}
          </button>
        ))}
      </div>
      <div
        className="cas-switch"
        role="group"
        aria-label="Compare sync versions"
      >
        {[0, 1].map((k) => {
          const j = index - (index % 2) + k,
            r = models[0].rows[j];
          return (
            <button
              key={k}
              aria-pressed={index === j}
              onClick={() => setIndex(j)}
            >
              {r.id} · {r.changeText}
            </button>
          );
        })}
      </div>
      <table aria-label="Rollout calendar UTC">
        <thead>
          <tr>
            <th>UTC</th>
            <th>14:00</th>
            <th>15:00</th>
            <th>16:00</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line, i) => (
            <tr key={i}>
              <th scope="row">{["Start", "Target", ...names][i]}</th>
              {line.map((v, k) => (
                <td
                  key={k}
                  data-new={v.startsWith("D")}
                  data-diff={i >= 2 && v !== row.target[k]}
                >
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <details>
        <summary>Request, branch windows and expected report</summary>
        <p>{row.request}</p>
        <p>
          D71 · $11,000 · 14:00 or 15:00 UTC
          <br />
          D85 · $9,000 · 15:00 or 16:00 UTC
          <br />
          D42 · $7,000 · 14:00 or 16:00 UTC
        </p>
        <p>
          Expected · {row.expectedStatus} · <code>{row.expected}</code>
        </p>
      </details>
      <div className="mtg-runs" key={index}>
        {models.map((m, i) => (
          <Attempt name={names[i]} key={i} row={m.rows[index]} />
        ))}
      </div>
      <p>
        One medium-reasoning attempt per case and model. The replay starts at
        the parent commitment when available. Call counts include reads and
        waits. The 180-second limit includes service time. Results reflect saved
        actions and locally recorded model identities.
      </p>
      <a href="/crm-resync.json" download>
        Download 12 rollout attempts ↓
      </a>
    </section>
  );
}
