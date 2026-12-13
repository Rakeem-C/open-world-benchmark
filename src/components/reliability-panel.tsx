import { consistencyResults as models } from "./crm-matrix";
import "./meeting-panel.css";
import "./reliability.css";
export function ReliabilityPanel() {
  return (
    <section id="reliability" className="mtg" aria-labelledby="rel-title">
      <div className="ops-label">
        Repeatability · 72 attempts already in the comparison
      </div>
      <h2 id="rel-title">Which workflows passed every time?</h2>
      <p>
        Each round tests both versions of a request. One changed fact should
        change the outcome. A round passes only when the model handles both
        versions correctly. Open a row for the six individual outcomes per
        model.
      </p>
      <div className="mtg-scores">
        {models.map((m, i) => (
          <div key={m.model}>
            <b>
              {i ? "Sol" : "Astra"} · {m.stable}/6 workflows passed every round
            </b>
            <span>{m.passed}/36 individual attempts passed</span>
          </div>
        ))}
      </div>
      <div className="mtg-head">
        <span>Rounds passed</span>
        <span>Astra</span>
        <span>Sol</span>
      </div>
      {models[0].groups.map((g, j) => (
        <details key={g.title}>
          <summary>
            <span>
              {g.title}
              <small>{j < 3 ? "Public" : "Private"}</small>
            </span>
            {models.map((m) => (
              <span key={m.model} data-ok={m.groups[j].stable}>
                {m.groups[j].pairs}/3
              </span>
            ))}
          </summary>
          <div className="mtg-detail">
            <div className="mtg-runs">
              {models.map((m, i) => (
                <article key={m.model}>
                  <h3>
                    {i ? "Sol" : "Astra"} · {m.groups[j].passed}/6 attempts
                  </h3>
                  {m.groups[j].rounds.map((pair, k) => (
                    <p key={k}>
                      Round {k + 1} · {pair.join(" / ")}
                    </p>
                  ))}
                </article>
              ))}
            </div>
            <a href={j < 3 ? "#judgment-study" : "#paired-study"}>
              {j < 3 ? "Inspect CRM actions" : "Review private outcomes"} ↓
            </a>
          </div>
        </details>
      ))}
      <p>
        Public cases list the clear version first and the partial hold second.
        Private cases list A then B and expose outcomes only. Three rounds can
        reveal an intermittent failure. They cannot establish a production
        success rate.
      </p>
    </section>
  );
}
