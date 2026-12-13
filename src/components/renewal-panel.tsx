"use client";
import { useState } from "react";
import type { renewalStudy } from "../operations/renewal-study";
import "./meeting-panel.css";
import "./cascade-panel.css";
import "./renewal.css";
const names = ["Astra", "Sol"];
export function RenewalPanel({
  models,
}: {
  models: ReturnType<typeof renewalStudy>;
}) {
  const [index, select] = useState(0);
  const rows = models.map((m) => m.rows[index]);
  const row = rows[0];
  const other = models[0].rows[index ^ 1];
  return (
    <section
      id="renewal-study"
      className="mtg cas rnl"
      aria-labelledby="rnl-title"
    >
      <div className="ops-label">Renewals · Simulated CRM</div>
      <h2 id="rnl-title">Which invoices should get another email?</h2>
      <p>
        Eight reminders were interrupted. Resolve pending deliveries, honor
        opt-outs and retry at most one invoice per billing group. Spend up to 12
        credits to cover the highest dollar value. The dollar amount is the face
        value of invoices that received a new reminder. Payment collection is
        outside this task.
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
      <div className="cas-nav" role="group" aria-label="Choose renewal case">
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
        Best retry value <b>${row.targetValue.toLocaleString("en-US")}</b> ·{" "}
        {row.expectedStatus}. Highlighted inputs differ from{" "}
        <button className="rnl-link" onClick={() => select(index ^ 1)}>
          {other.id}
        </button>
        . Each result shows the action saved in the CRM and the reminder state.
      </p>
      <div className="rnl-table">
        <div className="rnl-head">
          <span>Invoice &amp; initial state</span>
          <span>Required</span>
          <span>Astra</span>
          <span>Sol</span>
        </div>
        {row.invoices.map((a, i) => {
          const b = other.invoices[i];
          const changed =
            a.status !== b.status || a.email !== b.email || a.group !== b.group;
          return (
            <div key={a.id} className="rnl-row">
              <div data-change={changed}>
                <b>
                  {a.id} · ${a.value.toLocaleString("en-US")}
                </b>
                <small>
                  {a.contact} · G{a.group} · {a.cost} credits
                </small>
                <small>
                  {a.status} · {a.email ? "email allowed" : "opted out"}
                  {changed ? " · changed" : ""}
                </small>
              </div>
              <div>
                <small>Required</small>
                {a.target}
              </div>
              {rows.map((r, j) => {
                const x = r.invoices[i];
                return (
                  <div
                    key={j}
                    data-miss={
                      x.actual !== a.target ||
                      x.closed !== ["prior", "retried"].includes(a.target)
                    }
                  >
                    <small>{names[j]}</small>
                    {x.actual}
                    <small>{x.closed ? "closed" : "open"}</small>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      <p>
        Prior deliveries include messages confirmed after waiting. Review tasks
        and holds keep the original reminder open. Full grades also check
        timing, authorization, exact task details and the final report.
      </p>
      <div className="mtg-runs">
        {rows.map((r, i) => (
          <article key={r.id + i}>
            <h3>
              {names[i]} · {r.verdict}
            </h3>
            <p>
              {r.records ? "Records matched" : "Records differed"} ·{" "}
              {r.reported ? "Report matched" : "Report missing or incorrect"} ·{" "}
              {r.steps}/44 calls
            </p>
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
        <a href="/crm-renewal.json" download>
          Download the 12 trial records ↓
        </a>{" "}
        · Locally recorded model identities. One attempt per version.
      </p>
    </section>
  );
}
