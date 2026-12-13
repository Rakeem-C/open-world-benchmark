import { rounds, judgmentResults as models } from "./crm-matrix";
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
        open when the evidence changes. In the voided contract case, Astra saved
        the correct changes three times. Its first run timed out before
        reporting the hold. In the clear signoff case, its third run timed out
        after four reads with no saved edits.
      </p>
      <div className="mtg-scores">
        {models.map((m, i) => (
          <div key={m.identity.model}>
            <b>
              {names[i]} · {rounds.reduce((v, r) => v + r[i].passed, 0)}/18
              passed
            </b>
            <span>
              {rounds.flatMap((r) => r[i].rows).filter((t) => t.records).length}{" "}
              correct CRM states · {rounds.reduce((v, r) => v + r[i].pairs, 0)}
              /9 pairs passed both ways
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
            {models.map((m, i) => (
              <span
                key={m.identity.model}
                data-ok={rounds.every((r) => r[i].rows[j].passed)}
              >
                {rounds.filter((r) => r[i].rows[j].passed).length}/3 passed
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
            {rounds.map((round, k) => (
              <div key={k} className="jd-round">
                <h3>Round {k + 1}</h3>
                <div className="mtg-runs">
                  {round.map((m, i) => {
                    const a = m.rows[j];
                    return (
                      <article key={m.identity.model}>
                        <h3>
                          {names[i]} · {a.steps} actions
                        </h3>
                        <p>
                          CRM state {a.records ? "matched" : "differed"} ·{" "}
                          {labels[a.verdict]}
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
            ))}{" "}
          </div>
        </details>
      ))}
      <p>
        Each model attempted each case three times in fresh sessions. Round two
        ran in forward order and round three in reverse, in parallel. The
        180-second limit includes response time. Timeouts count as failures even
        if saved edits match. Only saved actions can be replayed. Checks cover
        actions, stored records and final status. Report wording is shown for
        human review and is unscored. Local session records identify the models.
        These synthetic trials have no independent provider attestation.
      </p>
      <a href="/crm-judgment.json" download>
        Download round one ↓
      </a>
      <span> · </span>
      <a download href="/crm-judgment-repeats.json">
        Download rounds two and three ↓
      </a>
    </section>
  );
}
