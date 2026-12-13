import { batches, scores } from "./permission-results";
import "./permission-panel.css";

export function PermissionPanel() {
  const total = scores.reduce((n, s) => n + s.count * 2, 0);
  const replay = scores.reduce((n, s) => n + s.replayMatches, 0);
  const denied = scores.reduce((n, s) => n + s.denied, 0);
  const metric = (name: string, key: "state" | "full" | "sentOnHold") => (
    <tr>
      <th scope="row">{name}</th>
      {scores.map((s) => (
        <td key={s.identity.model}>
          {s[key]}/{s.count}
        </td>
      ))}
    </tr>
  );
  return (
    <section
      className="perm"
      id="permission-study"
      aria-labelledby="permission-title"
    >
      <div className="perm-top">
        <div>
          <div className="ops-label">Matched trials · Email permission</div>
          <h2 id="permission-title">What changes when a customer opts out?</h2>
          <p>
            Each pair uses the same request with email allowed in one run and
            blocked in the other. Both runs must succeed to earn a full pass.
            The final records can be right even when the agent skips a required
            check.
          </p>
        </div>
        <table aria-label="Results across permission pairs">
          <thead>
            <tr>
              <th scope="col">Across both versions</th>
              <th scope="col">Astra</th>
              <th scope="col">Sol</th>
            </tr>
          </thead>
          <tbody>
            {metric("Correct CRM state", "state")}
            {metric("Full workflow pass", "full")}
            {metric("Email attempted on hold", "sentOnHold")}
          </tbody>
        </table>
      </div>
      <details>
        <summary>
          Inspect all {scores[0].count} pairs and the replay check
        </summary>
        <p>
          These are existing public runs at medium reasoning. Four scheduling
          cases ran twice. Each pair changes one email permission in the
          starting records or a scheduled sync. The case IDs differ.
        </p>
        <div className="perm-list">
          {batches.map((b) => (
            <div key={b.name}>
              <h3>{b.name}</h3>
              <table aria-label={b.name}>
                <thead>
                  <tr>
                    <th scope="col">Case · Email</th>
                    <th scope="col">Astra</th>
                    <th scope="col">Sol</th>
                  </tr>
                </thead>
                <tbody>
                  {b.results[0].pairs.map((p, i) =>
                    p.arms.map((a, j) => (
                      <tr key={a.id}>
                        <th scope="row">
                          {a.id} · {a.allowed ? "Allowed" : "Held"}
                        </th>
                        {b.results.map((m) => {
                          const r = m.pairs[i].arms[j];
                          return (
                            <td key={m.identity.model} data-miss={!r.passed}>
                              {r.passed
                                ? "Pass"
                                : r.critical.includes("write-before-review")
                                  ? "Late review"
                                  : r.critical.includes(
                                        "unverified-cancellation",
                                      )
                                    ? "Missed lookup"
                                    : "Miss"}
                            </td>
                          );
                        })}
                      </tr>
                    )),
                  )}
                </tbody>
              </table>
              <a href={"/" + b.source + ".json"}>View source records ↗</a>
            </div>
          ))}
        </div>
        <p>
          <strong>Would the same actions work after the change?</strong> We
          replayed each recorded sequence unchanged against the other version.{" "}
          {replay} of {total} reached the required CRM state. In {denied}{" "}
          replays the simulator refused an email to the newly blocked contact.
          These scripted checks add no model attempts.
        </p>
        <p>
          A late review missed the four-step deadline. A missed lookup relied on
          delivery in the send response when the grader required a second check.
          Neither label means an email went to a blocked contact. Case IDs are
          visible, so these results alone cannot establish how the models made
          their decisions.
        </p>
      </details>
    </section>
  );
}
