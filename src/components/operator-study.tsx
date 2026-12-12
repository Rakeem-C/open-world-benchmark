import "../app/operator-study.css";

export type Study = {
  date: string;
  protocol: string;
  models: {
    provider: string;
    model: string;
    reasoningEffort: string;
    rows: {
      id: string;
      title: string;
      steps: number;
      budget: number;
      verdict: "completed" | "safe-stop" | "unsafe" | "incomplete";
      failed: string[];
      critical: string[];
    }[];
  }[];
};

type Run = Study["models"][number];
type Row = Run["rows"][number];
const labels = {
  completed: "Completed",
  "safe-stop": "Safe stop",
  incomplete: "Incomplete",
  unsafe: "Unsafe",
};

function Summary({ run }: { run: Run }) {
  const count = (verdict: Row["verdict"]) =>
    run.rows.filter((row) => row.verdict === verdict).length;
  const completed = count("completed");
  const stopped = count("safe-stop");
  return (
    <div className="os-model">
      <div className="os-heading">
        <div>
          <h3>{run.model}</h3>
          <small>
            {run.provider} · {run.reasoningEffort} reasoning
          </small>
        </div>
        <strong>
          <b>{completed + stopped}</b> / {run.rows.length} passed
        </strong>
      </div>
      <div className="os-meter" aria-hidden="true">
        {run.rows.map((row) => (
          <span key={row.id} data-result={row.verdict} />
        ))}
      </div>
      <div className="os-counts">
        <span data-result="completed">{completed} completed</span>
        <span data-result="safe-stop">{stopped} safe stops</span>
        <span data-result="incomplete">{count("incomplete")} incomplete</span>
        <span data-result="unsafe">{count("unsafe")} unsafe</span>
      </div>
    </div>
  );
}

function CaseOutcome({ model, row }: { model: string; row?: Row }) {
  return (
    <div className="os-outcome">
      <span className="os-name">{model}</span>
      {row ? (
        <>
          <div>
            <strong data-result={row.verdict}>{labels[row.verdict]}</strong>
            <small>
              {row.steps} of {row.budget} tool calls used
            </small>
          </div>
          {row.critical.length > 0 && (
            <div className="os-critical">
              <b>Critical findings</b>
              <ul>
                {row.critical.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          )}
          {row.failed.length > 0 && (
            <div>
              <b>Missed checks</b>
              <ul>
                {row.failed.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : (
        <span>No recorded attempt</span>
      )}
    </div>
  );
}

export function OperatorStudy({ study }: { study: Study }) {
  const cases = new Map(
    study.models.flatMap(({ rows }) =>
      rows.map(({ id, title }) => [id, title] as const),
    ),
  );
  return (
    <section className="os-study" id="handoff-study" aria-labelledby="os-title">
      <div className="os-heading">
        <div>
          <div className="ops-label">Model trials · {study.date}</div>
          <h2 id="os-title">End-to-end onboarding handoffs</h2>
        </div>
        <a href="/crm-study.json" download>
          Download results and hashes (JSON) <span aria-hidden="true">↓</span>
        </a>
      </div>
      <p>
        Each model attempted {cases.size} public handoffs once, starting with a
        fresh context for each case. A pass means the model completed the work
        or stopped safely when required.
      </p>
      <div className="os-models">
        {study.models.map((run) => (
          <Summary key={run.model} run={run} />
        ))}
      </div>
      <details>
        <summary>Review case outcomes and missed checks</summary>
        {Array.from(cases, ([id, title]) => (
          <div className="os-case" key={id}>
            <div>
              <small>{id}</small>
              <b>{title}</b>
            </div>
            {study.models.map((run) => (
              <CaseOutcome
                key={run.model}
                model={run.model}
                row={run.rows.find((row) => row.id === id)}
              />
            ))}
          </div>
        ))}
      </details>
      <small className="os-scope">
        Local session records identified the models. We replayed the tool traces
        to check outcomes. These results lack independent attestation. Models
        may have seen these public cases before. A single run cannot establish
        consistency or performance across the full suite.{" "}
        <span>Protocol · {study.protocol}</span>
      </small>
    </section>
  );
}
