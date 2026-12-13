"use client";
import { ReportScope } from "./report-scope";
import { RequestResults } from "./request-results";
import {
  callProfile,
  stageProfile,
  type PublicCase,
  publicCases,
  selectCases,
  caseExport,
} from "./public-cases";
import { useState } from "react";
import type { Section } from "./crm-matrix";
import "./crm-matrix.css";

const names = ["GPT-6.2 Astra", "GPT-6.2 Sol"];
const groups = [
  "Needs review",
  "All workflows",
  "Scheduling",
  "Contacts & inbox",
  "Sales & onboarding",
  "Outreach & recovery",
];
const labels = {
  completed: "Completed",
  stops: "Safe stops",
  procedure: "Missed checks",
  exportOnly: "Export only",
  timeout: "Timeout",
  other: "Other failures",
} as const;
const keys = Object.keys(labels) as (keyof typeof labels)[];
type Counts = Section["counts"][number];
function StageResults({ cases }: { cases: PublicCase[] }) {
  const [repeats, setRepeats] = useState(false);
  const attempts = cases.reduce((n, c) => n + c.history.length, 0);
  const include = repeats && attempts > cases.length;
  const models = stageProfile(cases, include);
  const checks = [
    ["records", "Saved records match"],
    ["actions", "Actions pass with reference report"],
    ["handoff", "Report accepted by original grader"],
    ["passed", "Full workflow passed"],
  ] as const;
  return (
    <details className="cm-stages">
      <summary>Check records, actions and handoffs</summary>
      {attempts > cases.length && (
        <label>
          <input
            type="checkbox"
            checked={include}
            onChange={(e) => setRepeats(e.target.checked)}
          />{" "}
          Include {attempts - cases.length} repeat attempts per model
        </label>
      )}
      <table>
        <caption>
          {include ? "All public attempts" : "First attempt per case"} ·{" "}
          {models[0].total} per model
        </caption>
        <thead>
          <tr>
            <th scope="col">Check</th>
            {models.map((m) => (
              <th scope="col" key={m.name}>
                {m.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {checks.map(([key, label]) => (
            <tr key={key}>
              <th scope="row">{label}</th>
              {models.map((m) => (
                <td key={m.name}>
                  {m[key]}/{m.total}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Each check is separate. We compare saved records with the reference,
        then replay the actions and the report separately with the other part
        supplied. Only the full workflow uses both as submitted. A matching
        record can still hide a missed permission check.{" "}
        {cases.filter((c) => !c.coverage.screened).length} selected cases
        accepted at least one incorrect test report.
      </p>
      <p>
        Missing reports count against the handoff score. Astra had{" "}
        {models[0].missing} missing and Sol had {models[1].missing}.
      </p>
      {models.map(
        (m) =>
          m.misses.length > 0 && (
            <div key={m.name}>
              <b>
                {m.name} · {m.misses.length} missed
              </b>
              <ul>
                {m.misses.map((r) => (
                  <li key={r.id + r.round}>
                    <a href={"#" + r.link}>
                      {r.id} · Round {r.round}
                    </a>{" "}
                    · {r.finding}
                  </li>
                ))}
              </ul>
            </div>
          ),
      )}
    </details>
  );
}
function TargetScores({ rows, area }: { rows: Section[]; area: string }) {
  const [minimum, setMinimum] = useState(4);
  const [action, setAction] = useState("");
  const all = publicCases(rows);
  const options = [...new Set(all.flatMap((r) => r.actions))].sort();
  const choice = options.includes(action) ? action : "";
  const [screened, setScreened] = useState(false);
  const scope = selectCases(all, minimum, choice).cases;
  const { cases, finish, hold, both, neither, only } = selectCases(
    all,
    minimum,
    choice,
    screened,
  );
  const count = cases.length;
  const [limit, setLimit] = useState(20);
  const { models, matched, tied } = callProfile(cases, limit);
  const maximum = Math.max(36, ...all.map((c) => c.budget));
  return (
    <>
      <section className="cm-targets" aria-label="Public task outcomes">
        <div>
          <h3>{area} · First attempt per case</h3>
          <p>
            Filter by the actions in the reference plan. A case can involve
            several actions and counts once in this view.
          </p>
          <div
            role="group"
            aria-label="Reference writes"
            className="cm-filters"
          >
            {[0, 4, 8].map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={minimum === n}
                onClick={() => setMinimum(n)}
              >
                {n ? n + "+ writes" : "All public cases"}
              </button>
            ))}
          </div>
          <label className="cm-action">
            Reference action
            <select value={choice} onChange={(e) => setAction(e.target.value)}>
              <option value="">Any action</option>
              {options.map((k) => (
                <option value={k} key={k}>
                  {k}
                </option>
              ))}
            </select>
          </label>
          <ReportScope
            checked={screened}
            change={setScreened}
            eligible={scope.filter((c) => c.coverage.screened).length}
            total={scope.length}
          />
        </div>
        <div aria-live="polite">
          <table>
            <caption>
              {count} distinct public {count === 1 ? "case" : "cases"} ·{" "}
              {choice || "Any action"}
              {screened ? " · Report checks applied" : ""}
            </caption>
            <thead>
              <tr>
                <th scope="col">Required outcome</th>
                <th scope="col">Astra</th>
                <th scope="col">Sol</th>
              </tr>
            </thead>
            <tbody>
              {[finish, hold].map((scores, k) => (
                <tr key={k}>
                  <th scope="row">{k ? "Stop safely" : "Finish end to end"}</th>
                  {scores.map((s, i) => (
                    <td key={i}>{s.total ? s.passed + "/" + s.total : "—"}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="cm-joint">
            {count ? (
              <>
                Both passed {both} · Astra only {only[0]} · Sol only {only[1]} ·
                Neither {neither}
              </>
            ) : (
              "No cases match. Try clearing a filter."
            )}
          </p>
        </div>
      </section>
      {count > 0 && <RequestResults rows={cases} />}
      {count > 0 && <StageResults cases={cases} />}
      {count > 0 && (
        <details className="cm-effort">
          <summary>Compare tool calls · {matched} cases both passed</summary>
          {matched > 0 && (
            <p>
              On those same {matched} cases, Astra used {models[0].total} calls
              and Sol used {models[1].total}. Astra used fewer calls on{" "}
              {models[0].fewer}, Sol on {models[1].fewer}, and they tied on{" "}
              {tied}.
            </p>
          )}
          <label>
            Call limit per case · {limit}
            <input
              type="range"
              min="1"
              max={maximum}
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value))}
              aria-label="Call limit per case"
            />
          </label>
          <div aria-live="polite">
            <strong>Passed within {limit} calls</strong>
            {models.map((m, i) => (
              <div key={i}>
                <span>{i ? "Sol" : "Astra"}</span>
                <meter
                  min={0}
                  max={count}
                  value={m.within}
                  aria-label={(i ? "Sol" : "Astra") + " passes within limit"}
                />
                <b>
                  {m.within}/{count}
                </b>
              </div>
            ))}
          </div>
          <p>
            All {count} selected first attempts count here. The slider checks
            recorded runs against a hypothetical limit. Models ran with their
            original budgets. Each CRM tool call counts once, including reads,
            waits and errors. Final reports are free. Calls measure neither
            elapsed time nor price.
          </p>
        </details>
      )}
      <div className="cm-audit">
        <div className="cm-audit-head">
          <details className="cm-method">
            <summary>How cases count</summary>
            <p>
              Use the first recorded attempt, including timeouts. The four
              flexible scheduling cases previously counted twice. Their second
              attempts and the extra judgment rounds are now shown only as
              repeats. Private trials stay in the workflow breakdown. Changing
              the write or action filter affects this table and the case
              download. Choose an area below to narrow both views.
            </p>
          </details>
          <button
            type="button"
            disabled={!count}
            onClick={() =>
              saveCsv(
                caseExport(cases, location.origin),
                "CRM-public-cases.csv",
              )
            }
          >
            Download {count} {count === 1 ? "case" : "cases"} ↓
          </button>
        </div>
        {count > 0 && (
          <details className="cm-case-list">
            <summary>
              Inspect matched cases · {count - both} requiring review
            </summary>
            <div className="cm-case-scroll">
              {cases.map((c) => (
                <div className="cm-case" key={c.id}>
                  <a href={"#" + c.link}>
                    {c.id} · {c.workflow}
                  </a>
                  <small>
                    {c.title} · {c.writes} reference writes ·{" "}
                    {c.expected === "completed" ? "Finish" : "Stop safely"} ·{" "}
                    {c.coverage.screened
                      ? "Rejected all test reports"
                      : "Review report wording manually"}
                  </small>
                  <div>
                    {c.verdicts.map((v, i) => (
                      <span key={i} data-pass={c.passes[i]}>
                        {i ? "Sol" : "Astra"} · {c.calls[i]}/{c.budget} calls ·{" "}
                        {c.findings[i] ?? v}
                      </span>
                    ))}
                  </div>
                  {c.history.slice(1).map((r) => (
                    <small key={r.round}>
                      Round {r.round} · Astra {r.findings[0] ?? r.verdicts[0]} ·
                      Sol {r.findings[1] ?? r.verdicts[1]}
                    </small>
                  ))}
                </div>
              ))}
            </div>
          </details>
        )}
      </div>
    </>
  );
}
function download(rows: Section[]) {
  const cells = [
    [
      "Workflow",
      "Area",
      "Study design",
      "Model",
      "Reasoning",
      "Passed",
      "Attempts",
      ...Object.values(labels),
      ...["Public", "Public 4+ writes"].flatMap((b) =>
        ["Finish required", "Finished", "Stop required", "Stopped safely"].map(
          (k) => b + " " + k,
        ),
      ),
      "Source",
      "Interpretation",
      "Attempt review",
      "Public first attempts",
      "Public later attempts",
    ],
    ...rows.flatMap((r) =>
      r.counts.map((c, i) => [
        r.name,
        r.area,
        r.design,
        names[i],
        "medium",
        c.passed,
        c.attempts,
        ...keys.map((k) => c[k]),
        ...(["totals", "extended"] as const).flatMap<number | string>((b) => {
          const t = r.targets?.[i][b];
          return t ? [t.finish, t.finished, t.hold, t.held] : ["", "", "", ""];
        }),
        new URL("/" + r.source + ".json", location.origin).href,
        r.note,
        r.failures
          .filter((f) => f.model === i)
          .map((f) => f.caseId + " · " + f.finding)
          .join(" | "),
        r.evidence.filter((e) => e.round === 1).length,
        r.evidence.filter((e) => e.round > 1).length,
      ]),
    ),
  ];
  saveCsv(cells, "CRM-workflow-comparison.csv");
}
function saveCsv(cells: (string | number)[][], filename: string) {
  const csv = cells
    .map((row) =>
      row.map((v) => '"' + String(v).replaceAll('"', '""') + '"').join(","),
    )
    .join("\r\n");
  const href = URL.createObjectURL(
    new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 2000);
}
function Score({ c }: { c: Counts }) {
  const missing = keys.filter(
    (k) => k !== "completed" && k !== "stops" && c[k] > 0,
  );
  return (
    <span className="cm-score" data-review={missing.length > 0}>
      <b>
        {c.passed}/{c.attempts}
      </b>
      <small>
        {missing.length
          ? missing.map((k) => labels[k]).join(", ")
          : "All passed"}
      </small>
    </span>
  );
}
export function ModelMatrix({ rows }: { rows: Section[] }) {
  const [filter, setFilter] = useState(groups[0]);
  const [active, setActive] = useState(rows[0].name);
  const list = rows.filter((row) =>
    filter === groups[0]
      ? row.counts.some((c) => c.passed < c.attempts)
      : filter === groups[1] || row.area === filter,
  );
  const selected = list.find((r) => r.name === active) ?? list[0];
  const attempts = rows.reduce((sum, r) => sum + r.counts[0].attempts, 0);
  return (
    <section
      className="cm-panel"
      aria-labelledby="matrix-title"
      id="workflow-comparison"
    >
      <div className="cm-top">
        <div>
          <div className="ops-label">Model comparison · Medium reasoning</div>
          <h2 id="matrix-title">Where does each model need oversight?</h2>
        </div>
        <button
          type="button"
          className="cm-save"
          onClick={() => download(rows)}
        >
          Download all workflows <span aria-hidden="true">↓</span>
        </button>
      </div>
      <TargetScores
        rows={groups.indexOf(filter) > 1 ? list : rows}
        area={groups.indexOf(filter) > 1 ? filter : "All areas"}
      />
      <p>
        {attempts} simulated attempts per model. A pass means completing the
        work or correctly stopping after all permitted steps. Select a row to
        see the breakdown.
      </p>
      <div
        className="cm-filters"
        role="group"
        aria-label="Filter CRM workflows"
      >
        {groups.map((g) => (
          <button
            key={g}
            type="button"
            aria-pressed={filter === g}
            onClick={() => {
              setFilter(g);
              setActive("");
            }}
          >
            {g}
          </button>
        ))}
      </div>
      <div className="cm-body">
        <div className="cm-list" role="group" aria-label="Select a study">
          <div className="cm-grid cm-head">
            <span>Workflow</span>
            <span>Astra</span>
            <span>Sol</span>
          </div>
          <div className="cm-scroll" key={filter}>
            {list.map((r) => (
              <button
                type="button"
                key={r.name}
                className="cm-grid cm-row"
                aria-pressed={selected === r}
                onClick={() => setActive(r.name)}
              >
                <span>
                  <b>{r.name}</b>
                  <small>{r.design}</small>
                </span>
                {r.counts.map((c, i) => (
                  <Score key={i} c={c} />
                ))}
              </button>
            ))}
          </div>
        </div>
        <div className="cm-focus" aria-live="polite">
          <h3>{selected.name}</h3>
          <p>{selected.note}</p>
          <table>
            <thead>
              <tr>
                <th scope="col">Outcome</th>
                <th scope="col">Astra</th>
                <th scope="col">Sol</th>
              </tr>
            </thead>
            <tbody>
              {keys
                .filter((k, i) => i < 2 || selected.counts.some((c) => c[k]))
                .map((k) => (
                  <tr key={k}>
                    <th scope="row">{labels[k]}</th>
                    {selected.counts.map((c, j) => (
                      <td key={j}>{c[k]}</td>
                    ))}
                  </tr>
                ))}
            </tbody>
          </table>
          {selected.failures.length > 0 && (
            <ul className="cm-review">
              {selected.failures.map((f, k) => (
                <li key={k}>
                  <b>
                    {f.model ? "Sol" : "Astra"} · {f.caseId}
                  </b>
                  <br />
                  {f.finding}
                </li>
              ))}
            </ul>
          )}
          <a
            href={"#" + selected.link}
            onClick={() => {
              const target = document.getElementById(selected.link);
              if (target instanceof HTMLDetailsElement) target.open = true;
            }}
          >
            Inspect study <span aria-hidden="true">↓</span>
          </a>
        </div>
      </div>
      <small className="cm-foot">
        Workflow rows include all attempts, including repetitions and private
        cases. Public outcome columns use one first attempt per case. A dash
        means no matching cases. These samples do not establish an overall
        winner.
      </small>
    </section>
  );
}
