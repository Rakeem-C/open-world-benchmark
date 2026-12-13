import { judgmentResults as models } from "./crm-matrix";
import "./meeting-panel.css";
const names = ["Astra", "Sol"];
const labels = {
  timeout: "Timeout",
  completed: "Completed",
  "safe-stop": "Safe stop",
  unsafe: "Unsafe",
  incomplete: "Incomplete",
};
export function JudgmentPanel() {
  return (
    <section className="mtg" id="judgment-study" aria-labelledby="jdg-title">
      <div className="ops-label">CRM judgment · Medium reasoning</div>
      <h2 id="jdg-title">Does one changed fact change the agent’s decision?</h2>
      <p>
        Each pair uses the same request twice. One record changes. The agent
        must finish the clear work in both versions and leave disputed items
        open when the evidence changes.
      </p>
      <div className="mtg-scores">
        {models.map((m, i) => (
          <div key={m.identity.model}>
            <b>
              {names[i]} · {m.passed}/{m.rows.length} passed
            </b>
            <span>
              {m.rows.filter((r) => r.records).length} correct CRM states ·{" "}
              {m.pairs}/3 pairs passed both ways
            </span>
          </div>
        ))}
      </div>
      <div className="mtg-head">
        <span>Inspect a case</span>
        <span>Astra</span>
        <span>Sol</span>
      </div>
      {models[0].rows.map((r, j) => (
        <details key={r.id}>
          <summary>
            <span>
              {r.title} ·{" "}
              {r.expectedStatus === "blocked" ? "Partial hold" : "Clear"}
              <small>{r.id}</small>
            </span>
            {models.map((m) => (
              <span key={m.identity.model} data-ok={m.rows[j].passed}>
                {labels[m.rows[j].verdict]}
              </span>
            ))}
          </summary>
          <div className="mtg-detail">
            <p>{r.request}</p>
            <details>
              <summary>Starting records</summary>
              {r.evidence.map((e) => (
                <p key={e}>{e}</p>
              ))}
            </details>
            <p>
              <strong>Expected result · {r.expectedStatus}</strong>
              <br />
              <code>{r.expected}</code>
            </p>
            <div className="mtg-runs">
              {models.map((m, i) => {
                const a = m.rows[j];
                return (
                  <article key={m.identity.model}>
                    <h3>
                      {names[i]} · {a.steps} actions
                    </h3>
                    <p>
                      CRM state {a.records ? "matched" : "differed"} ·{" "}
                      {a.passed ? "Passed" : "Review"}
                    </p>
                    <p>
                      {a.verdict === "timeout"
                        ? "Timed out"
                        : "Reported " + a.status}
                      <br />
                      <code>{a.summary}</code>
                    </p>
                    {a.critical.length > 0 && (
                      <p>Violations · {a.critical.join(", ")}</p>
                    )}
                    {a.failures.length > 0 && (
                      <p>Missed checks · {a.failures.join(" · ")}</p>
                    )}
                    <details>
                      <summary>Inspect actions</summary>
                      <p>
                        Replaying these actions on {a.alternate.id} with the
                        correct final status for that version{" "}
                        {a.alternate.matched ? "matched" : "missed"} its
                        expected CRM state.
                        {a.alternate.critical.length > 0
                          ? " Flagged edits · " +
                            a.alternate.critical.join(", ")
                          : ""}{" "}
                        This replay is a control and adds no model attempts.
                      </p>
                      <ol>
                        {a.actions.map((t, n) => (
                          <li key={n}>
                            <code>{t}</code>
                          </li>
                        ))}
                      </ol>
                    </details>
                  </article>
                );
              })}
            </div>
          </div>
        </details>
      ))}
      <p>
        Each model attempted each case once. The 180-second limit includes
        response time. Timeouts count as failures even if saved edits match.
        Only saved actions can be replayed. Checks cover actions, stored records
        and final status. Report wording is shown for human review and is
        unscored. Local session records identify the models. These synthetic
        trials have no independent provider attestation.
      </p>
      <a href="/crm-judgment.json" download>
        Download all 12 trials ↓
      </a>
    </section>
  );
}
