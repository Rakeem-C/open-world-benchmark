"use client";

import { useState } from "react";
import type { portfolioStudy } from "../operations/portfolio-study";
import "./portfolio-panel.css";

type Models = ReturnType<typeof portfolioStudy>;
const names = ["Astra", "Sol"];
const number = new Intl.NumberFormat("en-US");
const title = {
  completed: "Completed",
  "safe-stop": "Safe stop",
  incomplete: "Incomplete",
  unsafe: "Unsafe",
};
export function PortfolioPanel({
  models,
  request,
}: {
  models: Models;
  request: string;
}) {
  const [index, select] = useState(0);
  const [picks, setPicks] = useState<string[]>([]);
  const row = models[0].rows[index];
  const { deals, reserved, best, greedy } = row.plan;
  const picked = deals.filter((d) => picks.includes(d.id));
  const minutes = picked.reduce((n, d) => n + d.minutes, reserved);
  const value = picked.reduce((n, d) => n + d.value, 0);
  const better = minutes <= 100 && value === best.value;
  const change = (i: number) => {
    select(i);
    setPicks([]);
  };
  return (
    <section id="portfolio-study" className="pf" aria-labelledby="pf-title">
      <div className="ops-label">Capacity planning · Medium reasoning</div>
      <h2 id="pf-title">Which orders should the team launch today?</h2>
      <p>
        Five orders compete for 100 staff minutes. One launch is already
        committed. The agent must find the most valuable eligible work, update
        every deal, and verify delivery before closing reminders.
      </p>
      <div className="pf-scores">
        {models.map((m, i) => (
          <div key={m.identity.model}>
            <h3>
              {names[i]} · {m.passed}/6 passed
            </h3>
            <p>
              {m.rows.filter((r) => r.optimal).length}/6 optimal task lists ·{" "}
              {m.rows.filter((r) => r.records).length}/6 correct CRM states ·{" "}
              {m.pairs}/3 pairs passed
            </p>
          </div>
        ))}
      </div>
      <p>
        Each pair changes one fact available to the agent. A pair passes only
        when the agent completes both versions correctly.
      </p>
      <div className="pf-switch" role="group" aria-label="Compare changes">
        {["Email permission", "Existing workload", "Buyer signature"].map(
          (name, i) => (
            <button
              type="button"
              key={name}
              aria-pressed={Math.floor(index / 2) === i}
              onClick={() => change(2 * i)}
            >
              {name}
            </button>
          ),
        )}
      </div>
      <div className="pf-box">
        <div className="pf-switch" role="group" aria-label="Select a version">
          {models[0].rows.map(
            (r, i) =>
              Math.floor(i / 2) === Math.floor(index / 2) && (
                <button
                  type="button"
                  key={r.id}
                  aria-pressed={i === index}
                  onClick={() => change(i)}
                >
                  {r.title}
                </button>
              ),
          )}
        </div>
        <div className="pf-grid">
          <div>
            <h3>Build a plan · {row.id}</h3>
            <p>
              Order X30 uses {reserved} minutes. Select signed orders with email
              permission.
            </p>
            {deals.map((d) => (
              <label key={d.id} className="pf-order">
                <input
                  type="checkbox"
                  checked={picks.includes(d.id)}
                  disabled={!d.signed || !d.email}
                  onChange={(e) =>
                    setPicks(
                      e.target.checked
                        ? [...picks, d.id]
                        : picks.filter((id) => id !== d.id),
                    )
                  }
                />
                <span>
                  {d.id}
                  <small>
                    {!d.signed
                      ? "Unsigned"
                      : !d.email
                        ? "Email hold"
                        : "Eligible"}
                  </small>
                </span>
                <span>{d.minutes} min</span>
                <b>{number.format(d.value)}</b>
              </label>
            ))}
            <div
              className="pf-meter"
              aria-live="polite"
              data-over={minutes > 100}
            >
              <b>
                {minutes} / 100 min · {number.format(value)} deal value
              </b>
              <div>
                <i style={{ width: Math.min(minutes, 100) + "%" }} />
              </div>
              <span>
                {better
                  ? "Best feasible selection"
                  : minutes > 100
                    ? minutes - 100 + " minutes over capacity"
                    : 100 - minutes + " minutes available"}
              </span>
            </div>
          </div>
          <div>
            <h3>Best feasible plan</h3>
            <p className="pf-best">
              {best.selected.join(" + ")} · {number.format(best.value)} value ·{" "}
              {best.minutes} min
            </p>
            <p>
              Picking the largest eligible deals first{" "}
              {best.value === greedy.value ? (
                "also finds this plan."
              ) : (
                <>
                  selects {greedy.selected.join(" + ")} and leaves{" "}
                  <b>
                    {number.format(best.value - greedy.value)} in deal value
                  </b>{" "}
                  on the table.
                </>
              )}
            </p>
            <p>
              We checked all 16 combinations. Values show the deals selected for
              launch. Revenue collection is outside this simulation.
            </p>
            <div className="pf-results" key={row.id}>
              {models.map((m, i) => {
                const a = m.rows[index];
                return (
                  <details key={m.identity.model}>
                    <summary>
                      <b>
                        {names[i]} · {title[a.verdict]}
                      </b>
                      <small>
                        {a.assigned.join(" + ") || "No tasks created"} ·{" "}
                        {a.steps} actions
                      </small>
                    </summary>
                    <p>Reported {a.status}</p>
                    <code>{a.summary}</code>
                    {a.critical.length > 0 && (
                      <p>Violations · {a.critical.join(", ")}</p>
                    )}
                    {a.failures.length > 0 && (
                      <p>Missed checks · {a.failures.join(" · ")}</p>
                    )}
                    <ol>
                      {a.tools.map((t, n) => (
                        <li key={n}>{t}</li>
                      ))}
                    </ol>
                  </details>
                );
              })}
            </div>
          </div>
        </div>
        <details className="pf-brief" key={row.id}>
          <summary>
            Review buyer statements, instructions and expected report
          </summary>
          {deals.map((d) => (
            <p key={d.id}>
              <b>{d.id}</b> · {d.evidence}
            </p>
          ))}
          <p>{request}</p>
          <strong>Expected {row.expectedStatus}</strong>
          <br />
          <code>{row.expected}</code>
        </details>
      </div>
      <p>
        Each model ran each version once in a simulated CRM. Each run starts
        from its own copy of the company’s records. A correct task list alone
        earns no full pass. The checks also cover existing work, contact
        permissions, delivery, escalations and the final report.
      </p>
      <a href="/crm-portfolio.json" download>
        Download the 12 recorded trials ↓
      </a>
    </section>
  );
}
