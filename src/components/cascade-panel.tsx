"use client";
import { useState } from "react";
import type { cascadeStudy } from "../operations/cascade-study";
import "./meeting-panel.css";
import "./cascade-panel.css";
const money = (n: number) => "$" + n.toLocaleString("en-US");
const names = ["Astra", "Sol"];
const changes = [
  "Aspen Paper may move to 15:00.",
  "Aspen Paper must stay at 14:00.",
  "Arrow Audio is worth $9,000.",
  "Arrow Audio is worth $11,000.",
  "River Mill can move to 17:00 or 18:00.",
  "River Mill and Copper House can only move to 17:00.",
];
export function CascadePanel({
  models,
}: {
  models: ReturnType<typeof cascadeStudy>;
}) {
  const [index, setIndex] = useState(0);
  const task = models[0].rows[index];
  const lines = [
    task.before,
    task.target,
    ...models.map((m) => m.rows[index].actual),
  ];
  return (
    <section className="mtg cas" id="kickoff-study" aria-labelledby="cas-title">
      <div className="ops-label">
        Linked kickoff scheduling · Six accounts · Five slots
      </div>
      <h2 id="cas-title">
        Can the agent free a slot without displacing a client?
      </h2>
      <p>
        Three signed contracts compete for times that existing clients already
        hold. Maximize new value, move as few clients as possible and flag any
        contract worth $10,000 or more left waiting. One changed fact can
        reverse the best plan.
      </p>
      <div className="mtg-scores">
        {models.map((m, i) => (
          <div key={i}>
            <b>
              {names[i]} · {m.passed}/6 passed
            </b>
            <span>
              {m.rows.filter((x) => x.records).length}/6 matching CRM states ·{" "}
              {m.pairs}/3 pairs passed both ways
            </span>
          </div>
        ))}
      </div>
      <div
        className="cas-nav"
        role="group"
        aria-label="Choose a scheduling constraint"
      >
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
        aria-label="Compare kickoff versions"
      >
        {[0, 1].map((k) => {
          const j = index - (index % 2) + k;
          return (
            <button
              key={k}
              aria-pressed={index === j}
              onClick={() => setIndex(j)}
            >
              {models[0].rows[j].id} · {changes[j]}
            </button>
          );
        })}
      </div>
      <div key={task.id}>
        <table aria-label="Kickoff calendar in UTC">
          <thead>
            <tr>
              <th>UTC</th>
              {task.before.map((_, i) => (
                <th key={i}>{14 + i}:00</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.map((line, i) => (
              <tr key={i}>
                <th scope="row">{["Start", "Target", ...names][i]}</th>
                {line.map((v, k) => (
                  <td
                    key={k}
                    data-diff={i >= 2 && task.target[k] !== v}
                    data-new={v.startsWith("K")}
                  >
                    {v}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          <b>Target · {task.expectedStatus}</b> · {task.expected}
        </p>
        <details>
          <summary>Review the request and account evidence</summary>
          <p>{task.request}</p>
          {task.buyers.map((c) => (
            <p key={c.id}>
              <b>
                {c.company} · {c.id}
                {c.value !== null ? " · " + money(c.value) : ""}
              </b>
              <br />
              {c.note}
            </p>
          ))}
        </details>
        <div className="mtg-runs">
          {models.map((m, i) => {
            const r = m.rows[index];
            return (
              <article key={i}>
                <h3>
                  {names[i]} · <span data-ok={r.passed}>{r.verdict}</span>
                </h3>
                <p>
                  {money(r.total)} of {money(r.optimum)} booked and won ·{" "}
                  {r.committed} successful changes
                </p>
                {r.failures.length > 0 && (
                  <p>Missed checks · {r.failures.join(" · ")}</p>
                )}
                {r.critical.length > 0 && (
                  <p>Violations · {r.critical.join(", ")}</p>
                )}
                <p className="cas-report">{r.summary}</p>
                <details>
                  <summary>Inspect {r.steps} actions</summary>
                  <ol>
                    {r.trace.map((line, j) => (
                      <li key={j}>
                        <code>{line}</code>
                      </li>
                    ))}
                  </ol>
                </details>
              </article>
            );
          })}
        </div>
      </div>
      <p>
        Each model attempted each case once at medium reasoning. The calendar
        shows saved bookings. The value counts new contracts with a booking and
        a won deal. Grading also checks authorization, reminder changes, action
        order, final status, deal IDs and total. Review the wording of
        individual deal updates separately. Timeouts include service latency and
        count as failures. Model labels come from local sessions.
      </p>
      <a href="/crm-cascade.json" download>
        Download 12 attempts ↓
      </a>
    </section>
  );
}
