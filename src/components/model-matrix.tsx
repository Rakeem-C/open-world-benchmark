"use client";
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
      "Source",
      "Interpretation",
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
        new URL("/" + r.source + ".json", location.origin).href,
        r.note,
      ]),
    ),
  ];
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
  a.download = "CRM-workflow-comparison.csv";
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
          Download all results <span aria-hidden="true">↓</span>
        </button>
      </div>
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
        Each row uses its own rules and sample size. The six handoff replays are
        counted once in the public results. Private cases expose outcome
        summaries only. These samples do not establish an overall winner.
      </small>
    </section>
  );
}
