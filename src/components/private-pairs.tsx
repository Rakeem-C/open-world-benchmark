import evidence from "../../public/crm-pairs.json";
import { pairedStudy, families } from "../operations/paired-study";
import "../app/private-pairs.css";

const models = pairedStudy(evidence);
const names = ["GPT-6.2 Astra", "GPT-6.2 Sol"];
const descriptions = [
  "Assign scarce appointments while respecting time zones, permissions and open deal values.",
  "Reconcile signed minutes, credits and approval limits before releasing an invoice.",
  "Resolve delayed receipts and check fresh consent before sending a replacement.",
];
export function PrivatePairs() {
  return (
    <section
      className="ws-study pp-study"
      id="paired-study"
      aria-labelledby="pp-title"
    >
      <div className="ws-heading">
        <div>
          <div className="ops-label">Private simulation · Repeated trials</div>
          <h2 id="pp-title">Does the model adapt when one fact changes?</h2>
        </div>
        <a className="ws-download" href="/crm-pairs.json" download>
          Download outcomes and hashes ↓
        </a>
      </div>
      <p>
        We gave each model the same request with two different CRM records. One
        fact changed the right decision. A pair passes only when the model
        handles both versions correctly, including the final export. We repeated
        each pair three times.
      </p>
      <div className="ws-models">
        {models.map((m, i) => (
          <div className="ws-model" key={m.model}>
            <div className="ws-heading">
              <h3>{names[i]}</h3>
              <span className="ws-passed">
                <b>{m.pairs}</b> / 9 pairs passed
              </span>
            </div>
            <small>
              {m.operations} of 18 passed CRM checks · {m.exportOnly} failed
              only the export
            </small>
            <div className="ws-counts">
              {(
                [
                  ["completed", m.completed, "completed"],
                  ["safe-stop", m.stops, "safe stops"],
                  ["incomplete", m.incomplete, "incomplete"],
                  ["unsafe", m.unsafe, "unsafe"],
                  [
                    "timeout",
                    m.timeouts,
                    m.timeouts === 1 ? "timeout" : "timeouts",
                  ],
                ] as const
              ).map(([v, n, label]) => (
                <span key={v} data-result={v}>
                  <b>{n}</b> {label}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
      <p className="ws-help">
        Astra reached the 180-second deadline once during renewal processing.
        Its CRM state is unknown. Sol handled a messaging outage correctly but
        added commentary to a four-field export. Both missed one pair for
        different reasons.
      </p>
      <p className="ws-help">
        Expand a workflow to inspect both versions in each round. An export
        error means the CRM checks passed and the final response missed the
        required fields or format.
      </p>
      {families.map((name, index) => (
        <details key={name} id={"private-" + index} className="pp-group">
          <summary>
            <span>{name}</span>
            {models.map((m, i) => (
              <span key={m.model}>
                {names[i]} <strong>{m.groups[index].passed} / 3</strong>
              </span>
            ))}
          </summary>
          <p>{descriptions[index]}</p>
          <div className="pp-grid">
            {models.map((m, i) => (
              <div key={m.model}>
                <h3>{names[i]}</h3>
                {m.groups[index].pairs.map((pair) => (
                  <div className="pp-pair" key={pair.repeat}>
                    <span>Round {pair.repeat}</span>
                    {pair.trials.map((t) => (
                      <span
                        key={t.condition}
                        data-result={t.verdict}
                        data-receipt={t.receipt ?? "unrecorded"}
                      >
                        {t.condition} ·{" "}
                        {t.operationsPassed && !t.exportPassed
                          ? "Export error"
                          : {
                              "safe-stop": "Safe stop",
                              completed: "Completed",
                              unsafe: "Unsafe",
                              timeout: "Timeout",
                              incomplete: "Incomplete",
                            }[t.verdict]}
                        <small>
                          {t.steps === null
                            ? "No trace"
                            : t.steps + " of " + t.budget + " calls"}
                        </small>
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </details>
      ))}
      <small className="ws-scope">
        Both models used medium reasoning. We froze the cases and scoring rules
        before testing and replayed all 35 available receipts. A timeout has no
        trace and counts as a missed pair. The download includes outcomes and
        receipt hashes. The underlying cases remain private, so outside readers
        cannot reproduce the grades from that file alone. Three workflow
        families are too few for a general ranking.
      </small>
    </section>
  );
}
