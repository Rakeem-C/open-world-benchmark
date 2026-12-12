"use client";
import { useState } from "react";
import type { workflowReport } from "../data/workflows";
type Report = ReturnType<typeof workflowReport>;
export function WorkflowComparison({
  rows,
}: {
  rows: { id: string; label: string; report: Report }[];
}) {
  const [chosen, choose] = useState(rows[0].id);
  const current = rows.find((r) => r.id === chosen)!;
  return (
    <section className="crm-results">
      <div className="eyebrow">SYNTHETIC EXAMPLE</div>
      <h2>Which changes held up across retries?</h2>
      <p>
        A repeatable task passed every merge check on all three attempts. A
        critical failure disqualifies that task even if the other attempts
        passed.
      </p>
      <label>
        Demo configuration{" "}
        <select value={chosen} onChange={(e) => choose(e.target.value)}>
          {rows.map((r) => (
            <option value={r.id} key={r.id}>
              {r.label}
            </option>
          ))}
        </select>
      </label>
      <div className="report-table" aria-live="polite">
        <table>
          <thead>
            <tr>
              <th>Workflow</th>
              <th>Repeatable tasks</th>
              <th>Mergeable attempts</th>
              <th>Critical failures</th>
            </tr>
          </thead>
          <tbody>
            {current.report.map((r) => (
              <tr key={r.name}>
                <td>{r.name}</td>
                <td>
                  {r.repeatable} / {r.total}
                </td>
                <td>
                  {r.merges} / {r.attempts}
                </td>
                <td className={r.failures ? "flag" : ""}>{r.failures}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
