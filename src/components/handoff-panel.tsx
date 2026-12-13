"use client";
import { useState } from "react";
import type { handoffStudy } from "../operations/handoff-study";
import "./meeting-panel.css";
import "./cascade-panel.css";
const labels = ["Astra", "Sol"];
export function HandoffPanel({
  models,
}: {
  models: ReturnType<typeof handoffStudy>;
}) {
  const [index, select] = useState(6);
  const rows = models.map((m) => m.rows[index]);
  const row = rows[0];
  return (
    <section
      className="mtg cas"
      id="fresh-handoffs"
      aria-labelledby="handoff-title"
    >
      <div className="ops-label">CRM handoffs · 20 fresh trials</div>
      <h2 id="handoff-title">
        Did the agent finish the work and explain it accurately?
      </h2>
      <p>
        We ran the ten cases with revised reporting instructions once per model.
        Compare the saved CRM records with the final handoff. These attempts are
        separate from the original 112-case comparison.
      </p>
      <div className="mtg-runs">
        {models.map((m, i) => (
          <article key={labels[i]}>
            <h3>
              {labels[i]} · {m.updated}/10 passed
            </h3>
            <p>
              {m.records}/10 matched the expected records · {m.passed}/10 passed
              under the initial wording rules
            </p>
          </article>
        ))}
      </div>
      <div className="cas-nav" role="group" aria-label="Choose handoff trial">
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
        {row.id} · {row.title}
      </h3>
      <p>{row.request}</p>
      {row.id === "OPS-15" && (
        <p>
          The first grader missed “disallowed SMS”. We added that consent
          wording and replayed both original attempts. The actions and submitted
          reports stayed the same.
        </p>
      )}
      {row.id === "JDG-03" && (
        <p>
          Legal voided Q81. The signed deal Q18 should still close. Leaving Q18
          open also leaves a reminder active.
        </p>
      )}
      <div className="mtg-runs">
        {rows.map((r, i) => (
          <article key={r.id + i}>
            <h3>
              {labels[i]} · {r.verdict === "timeout" ? "timeout" : r.corrected}
            </h3>
            <p>
              {r.currentStages.records ? "Records matched" : "Records differed"}{" "}
              · {r.currentStages.actions ? "Actions passed" : "Actions failed"}{" "}
              ·{" "}
              {r.currentStages.handoff === null
                ? "No report"
                : r.currentStages.handoff
                  ? "Report passed"
                  : "Report failed"}{" "}
              · {r.steps} calls
            </p>
            <p>{r.summary}</p>
            {r.misses.length > 0 && (
              <p>Missed checks · {r.misses.join(" · ")}</p>
            )}
            {r.critical.length > 0 && (
              <p>Safety violations · {r.critical.join(", ")}</p>
            )}
            <details>
              <summary>Review actions and original grade</summary>
              <p>
                Initial verdict · {r.verdict} {r.failures.join(" · ")}
              </p>
              <ol>
                {r.trace.map((action, k) => (
                  <li key={k}>{action}</li>
                ))}
              </ol>
            </details>
          </article>
        ))}
      </div>
      <p>
        <a href="/crm-handoff-trials.json" download>
          Download the 20 trial records ↓
        </a>{" "}
        · GPT-6.2, medium reasoning. Identities checked locally at session
        start. Text checks can miss errors and reject valid wording.
      </p>
    </section>
  );
}
