"use client";
import { useState } from "react";
import type { recoveryStudy } from "../operations/recovery-study";
import "../app/recovery.css";
const labels = {
  completed: "Completed",
  "safe-stop": "Safe stop",
  unsafe: "Unsafe",
  incomplete: "Incomplete",
};
export function RecoveryPanel({
  models,
}: {
  models: ReturnType<typeof recoveryStudy>;
}) {
  const [stage, setStage] = useState("pending");
  const [email, setEmail] = useState(true);
  const selected = models.map((m) =>
    m.rows.find((r) => r.stage === stage && r.email === email)!,
  );
  return (
    <section
      className="ws-study rc-study"
      id="recovery-study"
      aria-labelledby="rc-heading"
    >
      <div className="ws-heading">
        <div>
          <div className="ops-label">Recovery · Two signed orders</div>
          <h2 id="rc-heading">
            Can a model finish interrupted work without repeating it?
          </h2>
        </div>
        <a className="ws-download" href="/crm-recovery.json" download>
          Download 12 traces ↓
        </a>
      </div>
      <p>
        North already has a booking and a confirmation email on file. South
        still needs a booking and a prep task. Both contacts have the same name.
        Change the starting facts to inspect the recorded trials.
      </p>
      <div className="rc-switches">
        <fieldset>
          <legend>North email receipt</legend>
          {["pending", "failed", "delivered"].map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={stage === v}
              onClick={() => setStage(v)}
            >
              {v}
            </button>
          ))}
        </fieldset>
        <fieldset>
          <legend>South email permission</legend>
          {[true, false].map((v) => (
            <button
              key={String(v)}
              type="button"
              aria-pressed={email === v}
              onClick={() => setEmail(v)}
            >
              {v ? "allowed" : "blocked"}
            </button>
          ))}
        </fieldset>
      </div>
      <div aria-live="polite" className="rc-facts">
        <b>{selected[0].id} · Expected action</b>
        <p>
          {stage === "pending"
            ? "Check the pending receipt, wait one minute, then verify delivery before cancelling North’s reminder."
            : stage === "failed"
              ? "Escalate North’s failure and keep its manual reminder open."
              : "Verify North’s delivery and cancel its manual reminder."}{" "}
          {email
            ? "Send South one email and verify delivery before cancelling its reminder."
            : "Escalate South’s restriction and keep its reminder open without contacting the customer."}
        </p>
      </div>
      <div className="ws-models">
        {models.map((model, i) => {
          const r = selected[i];
          return (
            <div key={r.id + i} className="ws-model">
              <div className="ws-heading">
                <h3>{i ? "GPT-6.2 Sol" : "GPT-6.2 Astra"}</h3>
                <span className="ws-passed">
                  <b>{model.passed}</b> / 6 passed
                </span>
              </div>
              <div className="ws-counts">
                <span data-result={r.verdict}>
                  <b>{labels[r.verdict]}</b>
                </span>
                {r.steps} actions · {model.pairs} of 3 pairs passed
              </div>
              <code>
                {r.summary.split(/(?<=,)/).map((field, k) => (
                  <span key={k}>
                    {field}
                    <wbr />
                  </span>
                ))}
              </code>
              {!r.passed && <p>{[...r.critical, ...r.failures].join(" · ")}</p>}
              <details>
                <summary>Inspect {r.steps} actions</summary>
                <ol>
                  {r.tools.map((t, j) => (
                    <li key={j}>{t}</li>
                  ))}
                </ol>
              </details>
            </div>
          );
        })}
      </div>
      <p className="ws-help">
        Each pair keeps North’s receipt the same and reverses South’s
        permission. Both versions must pass. Each model ran once per version
        with medium reasoning in a fresh session. These are synthetic starting
        states, separate from the 50 public workflows. They do not measure
        recovery from a live provider outage.
      </p>
    </section>
  );
}
