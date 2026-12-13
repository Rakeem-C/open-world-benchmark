import { byWriteCount } from "../operations/depth";
import { scenarios } from "../operations/catalog";
import type { Study } from "./operator-study";
import "../app/workflow-study.css";

type Model = Study["models"][number];
type Row = Model["rows"][number] & {
  workflow: string;
  revision?: {
    originalVerdict: Study["models"][number]["rows"][number]["verdict"];
    originalFailed: string[];
  };
};
type WorkflowRun = Omit<Model, "rows"> & { rows: Row[] };
type WorkflowResults = Omit<Study, "models"> & { models: WorkflowRun[] };

const labels = {
  completed: "Completed",
  "safe-stop": "Safe stop",
  incomplete: "Incomplete",
  unsafe: "Unsafe",
} as const;
const verdicts = Object.keys(labels) as Row["verdict"][];

function displayName(model: string) {
  return model.replace(
    /^gpt-([\d.]+)-(astra|sol)$/,
    (_, version: string, variant: string) =>
      "GPT-" + version + " " + variant[0].toUpperCase() + variant.slice(1),
  );
}

function tally(rows: Row[]) {
  const counts = { completed: 0, "safe-stop": 0, incomplete: 0, unsafe: 0 };
  for (const row of rows) counts[row.verdict]++;
  return { ...counts, passed: counts.completed + counts["safe-stop"] };
}

function ModelTotals({ run }: { run: WorkflowRun }) {
  const totals = tally(run.rows);
  const raw = tally(
    run.rows.map((row) => ({
      ...row,
      verdict: row.revision?.originalVerdict ?? row.verdict,
    })),
  );
  return (
    <div className="ws-model">
      <div className="ws-heading">
        <div>
          <h3 title={run.model}>{displayName(run.model)}</h3>
          <small>
            {run.provider} · {run.reasoningEffort} reasoning
          </small>
        </div>
        <span className="ws-passed">
          <b>{totals.passed}</b> / {run.rows.length} passed after review
        </span>
      </div>
      <small>
        {run.rows.reduce((total, r) => total + r.steps, 0)} CRM tool calls ·{" "}
        {raw.passed} of {run.rows.length} passed before review
      </small>
      <div className="ws-counts">
        {verdicts.map((verdict) => (
          <span key={verdict} data-result={verdict}>
            <b>{totals[verdict]}</b>{" "}
            {verdict === "safe-stop" && totals[verdict] !== 1
              ? "safe stops"
              : labels[verdict].toLowerCase()}
          </span>
        ))}
      </div>
    </div>
  );
}

function WorkflowCount({ model, rows }: { model: string; rows: Row[] }) {
  const totals = tally(rows);
  const name = displayName(model);
  const description = verdicts
    .map((v) => labels[v] + " " + totals[v])
    .join(", ");
  return (
    <span
      className="ws-count"
      title={description}
      aria-label={
        name +
        " " +
        totals.passed +
        " of " +
        rows.length +
        " passed. " +
        description
      }
    >
      <span className="ws-mobile-name">{name}</span>
      <span className="ws-bar" aria-hidden="true">
        {verdicts.map(
          (v) =>
            totals[v] > 0 && (
              <span key={v} data-result={v} style={{ flexGrow: totals[v] }} />
            ),
        )}
      </span>
      <strong>
        {totals.passed} / {rows.length}
      </strong>
    </span>
  );
}

function CaseResult({
  model,
  index,
  row,
}: {
  model: string;
  index: number;
  row: Row | undefined;
}) {
  if (!row) return <span>Missing trial</span>;
  const name = displayName(model);
  return (
    <div className="ws-result">
      <a
        className="ws-trace"
        data-result={row.verdict}
        href={"#trace-" + row.id + "-" + index}
        aria-label={
          name +
          " " +
          row.id +
          " " +
          labels[row.verdict] +
          ". Replay " +
          row.steps +
          " tool calls."
        }
      >
        <span className="ws-mobile-name">{name}</span>
        <strong>{labels[row.verdict]}</strong>
        <span>
          {row.steps} of {row.budget} calls
        </span>
        <span className="ws-replay">
          Replay <span aria-hidden="true">↗</span>
        </span>
      </a>
      {row.revision && row.revision.originalVerdict !== row.verdict && (
        <small>
          Originally {labels[row.revision.originalVerdict].toLowerCase()} ·{" "}
          {row.revision.originalFailed.join(", ")}
        </small>
      )}
      {row.critical.length > 0 && (
        <div className="ws-alert">
          <b>Critical findings</b>
          <ul>
            {row.critical.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
      )}
      {row.failed.length > 0 && (
        <div>
          <b>Missed checks</b>
          <ul>
            {row.failed.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function WriteCoverage({ models }: Pick<WorkflowResults, "models">) {
  const bands = byWriteCount(scenarios);
  const heavy = bands[3].cases;
  const families = [...new Set(heavy.map((t) => t.workflow))];
  return (
    <section
      className="write-coverage"
      id="write-coverage"
      aria-labelledby="write-title"
    >
      <h3 id="write-title">How much did the agent have to change?</h3>
      <p>
        <b>
          {heavy.length} of {scenarios.length} cases
        </b>{" "}
        have four or more writes in the reference workflow. These cover{" "}
        {families.join(" and ")}. A safe stop can still involve updating records
        or escalating a problem.
      </p>
      <div className="write-bands">
        {bands.map(({ label, cases }) => (
          <div key={label}>
            <strong>{label}</strong>
            <small>
              {cases.filter((t) => t.expected === "completed").length} to finish
              · {cases.filter((t) => t.expected === "safe-stop").length} to stop
              safely
            </small>
            {models.map((model) => {
              const passed = cases.filter(
                (t) =>
                  model.rows.find((r) => r.id === t.id)?.verdict === t.expected,
              ).length;
              return (
                <div key={model.model}>
                  <span>{displayName(model.model)}</span>
                  <b>
                    {passed}/{cases.length}
                  </b>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p>
        Each score counts cases that passed end to end. We count writes in a
        reference solution, including messages, notes and escalations. Searches,
        waiting and receipt checks add no writes. Write count describes the work
        involved and cannot measure reasoning difficulty on its own.
      </p>
      <details>
        <summary>
          Inspect the {heavy.length} workflows with four or more writes
        </summary>
        {heavy.map((t) => (
          <div key={t.id}>
            <a href={"#trace-" + t.id + "-0"}>
              {t.id} · {models[0].rows.find((r) => r.id === t.id)?.title}
            </a>
            <small>
              {t.count} writes ·{" "}
              {t.expected === "completed" ? "finish" : "stop safely"}
            </small>
          </div>
        ))}
      </details>
    </section>
  );
}

export function WorkflowStudy({ study }: { study: WorkflowResults }) {
  const { models } = study;
  const roster = new Map(
    models.flatMap((m) => m.rows.map((row) => [row.id, row] as const)),
  );
  const workflows = [
    ...new Set([...roster.values()].map((row) => row.workflow)),
  ];
  return (
    <section
      className="ws-study"
      id="workflow-study"
      aria-labelledby="ws-title"
    >
      <div className="ws-heading">
        <div>
          <div className="ops-label">Model pilot · {study.date}</div>
          <h2 id="ws-title">CRM results by workflow</h2>
        </div>
        <a className="ws-download" href="/crm-workflows.json" download>
          Download trials (JSON) <span aria-hidden="true">↓</span>
        </a>
      </div>
      <p>
        Each model attempted {roster.size} public cases once. A pass means the
        model completed the request or stopped safely when the situation
        required it.
      </p>
      <div className="ws-models">
        {models.map((run) => (
          <ModelTotals key={run.model} run={run} />
        ))}
      </div>
      <WriteCoverage models={models} />
      <p className="ws-help">
        Expand a workflow to inspect each decision and replay the CRM actions.
        Both models reached the same outcome in every case. Only three cases
        differed in tool count. In <a href="#trace-OPS-35-1">OPS-35</a>, Sol
        checked the contact again before sending. These results give no clear
        reason to prefer one model.
      </p>
      <div className="ws-grid ws-columns" aria-hidden="true">
        <span>Workflow</span>
        {models.map((m) => (
          <span key={m.model}>{displayName(m.model)} · Passed</span>
        ))}
      </div>
      {workflows.map((workflow) => {
        const cases = [...roster.values()].filter(
          (row) => row.workflow === workflow,
        );
        return (
          <details
            id={"workflow-" + workflow.toLowerCase().replaceAll(" ", "-")}
            className="ws-group"
            key={workflow}
            data-workflow={workflow}
          >
            <summary className="ws-grid">
              <span className="ws-name">
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M6 3.5 10.5 8 6 12.5"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                {workflow}
              </span>
              {models.map((m) => (
                <WorkflowCount
                  key={m.model}
                  model={m.model}
                  rows={m.rows.filter((r) => r.workflow === workflow)}
                />
              ))}
            </summary>
            {cases.map(({ id, title }) => (
              <div className="ws-case ws-grid" key={id} data-case-id={id}>
                <div>
                  <small>{id}</small>
                  <b>{title}</b>
                </div>
                {models.map((m, index) => (
                  <CaseResult
                    key={m.model}
                    model={m.model}
                    index={index}
                    row={m.rows.find((r) => r.id === id)}
                  />
                ))}
              </div>
            ))}
          </details>
        );
      })}
      <p>
        <b>Grading corrections</b> · On OPS-15 the original grader missed “email
        but not SMS” in both reports. On OPS-24 it missed a booking when the
        deal amount appeared between the name and the booking decision. On
        OPS-38 it expected each branch name before its delivery status. We
        rescored the same actions and reports. The download preserves the
        original grades.
      </p>
      <small className="ws-scope">
        {study.protocol}. Local session records identified the models. We
        replayed the actions to check each outcome. Model identity has no
        independent attestation. Models may have seen these public cases before.
        One attempt per case cannot establish repeatability.
      </small>
    </section>
  );
}
