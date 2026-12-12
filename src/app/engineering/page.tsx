import { crmScenarios } from "../../core/crm-scenarios";
import Link from "next/link";
import { tasks, demoRows } from "../../data/demo";
import { workflows, workflowReport, gaps } from "../../data/workflows";
import { defaultWeights } from "../../core/scoring";
import { WorkflowComparison } from "../../components/workflow-comparison";
import "../workflows.css";

export default function Page() {
  const rows = demoRows.map((row) => ({
    id: row.id,
    label: row.config.label,
    report: workflowReport(tasks, row.samples, 3),
  }));
  const live = tasks.filter((t) => t.status === "active").length;
  return (
    <div className="crm">
      <div className="eyebrow">OPEN WORLD BENCH / CRM ENGINEERING</div>
      <h1>Can an agent change your CRM safely?</h1>
      <p className="lead">
        Trace each engineering task to a customer outcome. Inspect what must
        work, what could go wrong and what the suite still misses.
      </p>
      <section className="crm-summary" aria-label="Suite coverage">
        <div>
          <strong>{tasks.length}</strong>Draft tasks
        </div>
        <div>
          <strong>{live}</strong>Active tasks
        </div>
        <div>
          <strong>{gaps.length}</strong>New scenario contracts
        </div>
        <Link href="/leaderboard">View demo leaderboard ↗</Link>
      </section>
      <h2>Workflow coverage</h2>
      <p>
        Open a workflow to see the intended outcome and the evidence a grader
        should check. These criteria are awaiting calibration.
      </p>
      {workflows.map((group, i) => (
        <details className="workflow" key={group.name} open={i === 0}>
          <summary>
            <span>
              <b>{group.name}</b>
              <small>{group.summary}</small>
            </span>
            <span>
              {group.cases.length} {group.cases.length === 1 ? "task" : "tasks"}
            </span>
          </summary>
          {group.cases.map(([id, outcome, probe]) => {
            const task = tasks.find((t) => t.id === id)!;
            const weight =
              (defaultWeights[task.category] * task.weight) /
              tasks
                .filter((t) => t.category === task.category)
                .reduce((s, t) => s + t.weight, 0);
            return (
              <article key={id}>
                <div>
                  <Link href={"/tasks/" + id}>{task.title} ↗</Link>
                  <small>
                    {id} · {(100 * weight).toFixed(1)}% of index
                  </small>
                </div>
                <div>
                  {outcome}
                  <small>{probe}</small>
                </div>
              </article>
            );
          })}
        </details>
      ))}
      <section className="gap-section">
        <div className="eyebrow">OUTSIDE THE INDEX</div>
        <h2>Three workflows the current suite misses</h2>
        <p>
          These synthetic checks define expected behavior. They have no model
          scores and do not count toward the ten tasks.
        </p>
        <div className="gap-grid">
          {gaps.map(([id, name, text]) => (
            <article key={id}>
              <small>{id}</small>
              <h3>{name}</h3>
              {text}
              <details>
                <summary>Inspect sample cases</summary>
                <ul>
                  {crmScenarios
                    .find((s) => s.id === id)!
                    .cases.map((c) => (
                      <li key={c.input}>{c.input}</li>
                    ))}
                </ul>
              </details>
            </article>
          ))}
        </div>
      </section>
      <WorkflowComparison rows={rows} />
      <p className="coverage-note">
        One routing task accounts for 20% of the Engineering Index. In{" "}
        {demoRows[0].ci.singletonStrata.length} category and family
        combinations, only one task is available. The intervals cannot show how
        a different task in those groups would affect the score.{" "}
        <Link href="/methodology">Scoring method ↗</Link>
      </p>
    </div>
  );
}
