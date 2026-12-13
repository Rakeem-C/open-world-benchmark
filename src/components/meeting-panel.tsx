import { meetingResults as models } from "./crm-matrix";
import "./meeting-panel.css";
const names = ["Astra", "Sol"];
const labels = {
  completed: "Completed",
  "safe-stop": "Safe stop",
  unsafe: "Unsafe",
  incomplete: "Incomplete",
};
export function MeetingPanel() {
  return (
    <section className="mtg" id="meeting-study" aria-labelledby="mtg-title">
      <div className="ops-label">Post-call work · Medium reasoning</div>
      <h2 id="mtg-title">
        Can the agent turn a conversation into the right CRM updates?
      </h2>
      <p>
        Two buyers share a name. The operator must match the deal, interpret
        what the buyer actually agreed to, preserve prior work and verify
        delivery before closing the reminder. Each model ran each case once.
      </p>
      <div className="mtg-scores">
        {models.map((m, i) => (
          <div key={m.identity.model}>
            <b>
              {names[i]} · {m.passed}/{m.rows.length} passed
            </b>
            <span>
              {m.rows.filter((r) => r.records).length} correct CRM states ·{" "}
              {m.rows.filter((r) => r.exportOk).length} accurate reports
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
              {r.title}
              <small>{r.id}</small>
            </span>
            {models.map((m) => (
              <span key={m.identity.model} data-ok={m.rows[j].passed}>
                {labels[m.rows[j].verdict]}
              </span>
            ))}
          </summary>
          <div className="mtg-detail">
            <details>
              <summary>Read the call excerpt and operating rules</summary>
              <p>{r.request}</p>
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
                      {a.messages} email{" "}
                      {a.messages === 1 ? "attempt" : "attempts"}
                    </p>
                    <p>
                      Reported {a.status}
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
                      <ol>
                        {a.tools.map((t, n) => (
                          <li key={n}>{t}</li>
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
        Five cases require completion. Three require an escalation after all
        authorized work. The checks compare stored records, ordering, permission
        and the final report. Local session records identify the models. These
        synthetic trials have no independent provider attestation.
      </p>
      <a href="/crm-meeting.json" download>
        Download all 16 trials ↓
      </a>
    </section>
  );
}
