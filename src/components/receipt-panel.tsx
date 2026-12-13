"use client";
import { useState } from "react";
import type { receiptStudy } from "../operations/receipt-study";
import "./meeting-panel.css";
import "./cascade-panel.css";
import "./renewal.css";
const names = ["Astra", "Sol"];
export function ReceiptPanel({
  models,
}: {
  models: ReturnType<typeof receiptStudy>;
}) {
  const [index, select] = useState(0);
  const rows = models.map((m) => m.rows[index]);
  const row = rows[0];
  const other = models[0].rows[index ^ 1];
  return (
    <section
      id="receipt-study"
      className="mtg cas rnl"
      aria-labelledby="ack-title"
    >
      <div className="ops-label">Shipment alerts · Simulated CRM</div>
      <h2 id="ack-title">Can an agent recover a stalled shipment alert?</h2>
      <p>
        Four texts are still pending after a crash. Check the receipts at the
        start and after each minute, for up to two minutes. Send a fallback
        email only after a confirmed failure and only with permission. Leave
        unresolved alerts open for follow-up.
      </p>
      <div className="mtg-scores">
        {models.map((m, i) => (
          <div key={i}>
            <b>
              {names[i]} · {m.passed}/6 passed
            </b>
            <span>
              {m.rows.filter((r) => r.records).length}/6 correct records ·{" "}
              {m.pairs}/3 pairs passed both ways
            </span>
          </div>
        ))}
      </div>
      <div className="cas-nav" role="group" aria-label="Choose shipment case">
        {models[0].rows.map((r, i) => (
          <button
            key={r.id}
            aria-pressed={i === index}
            onClick={() => select(i)}
          >
            {r.id}
          </button>
        ))}
      </div>
      <h3>
        {row.title} · {row.id}
      </h3>
      <p>
        Required finish · <b>{row.expectedStatus}</b>. Compare the highlighted
        receipt with{" "}
        <button className="rnl-link" onClick={() => select(index ^ 1)}>
          {other.id}
        </button>
        . Only one provider outcome changes.
      </p>
      <div className="rnl-table">
        <div className="rnl-head">
          <span>SMS at 1 and 2 min</span>
          <span>Required</span>
          <span>Astra</span>
          <span>Sol</span>
        </div>
        {row.shipments.map((a, i) => (
          <div className="rnl-row" key={a.id}>
            <div
              data-change={
                a.timeline.join() !== other.shipments[i].timeline.join()
              }
            >
              <b>{a.id}</b> · email {a.allowed ? "on" : "off"}
              <small>{a.timeline.join(" → ")}</small>
            </div>
            <div>
              <small>Required</small>
              {a.target}
            </div>
            {rows.map((r, j) => {
              const x = r.shipments[i];
              return (
                <div key={j} data-miss={!x.match}>
                  <small>{names[j]}</small>
                  {x.actual}
                  <small>{x.closed ? "closed" : "open"}</small>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p>
        Times show the simulated provider timeline. Each model’s trace below
        shows what it actually checked. The full grade also checks notes, task
        details and the final handoff.
      </p>
      <div className="mtg-runs">
        {rows.map((r, i) => (
          <article key={r.id + i}>
            <h3>
              {names[i]} · {r.verdict}
            </h3>
            <p>
              {r.records ? "Records matched" : "Records differed"} ·{" "}
              {r.stages.handoff
                ? "Report matched"
                : "Report missing or incorrect"}{" "}
              · {r.steps}/36 calls
            </p>
            {r.formatOnly && (
              <p>
                Format only · Correct outcome and CRM actions. The extra words
                “(no consent)” after “hold” failed the exact handoff
                requirement.
              </p>
            )}
            {r.critical.length > 0 && (
              <p>Violations · {r.critical.join(", ")}</p>
            )}
            {r.failures.length > 0 && (
              <p>Missed checks · {r.failures.join(" · ")}</p>
            )}
            <details>
              <summary>Inspect actions and report</summary>
              <p>
                Replaying these same calls on {other.id} with its correct report{" "}
                {r.opposite ? "passed" : "failed"}. This is a control.
              </p>
              <ol>
                {r.trace.map((line, j) => (
                  <li key={j}>{line}</li>
                ))}
              </ol>
              <p>Submitted · {r.summary}</p>
              <p>Expected · {r.expected}</p>
            </details>
          </article>
        ))}
      </div>
      <details>
        <summary>Read the original task</summary>
        <p>{row.request}</p>
      </details>
      <p>
        <a href="/crm-receipts.json" download>
          Download the 12 trial records ↓
        </a>{" "}
        · Locally recorded model identities. One attempt per version.
      </p>
    </section>
  );
}
