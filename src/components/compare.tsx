"use client";
import { useState } from "react";
import type { DemoRow } from "../data/demo";
export function Compare({ rows }: { rows: DemoRow[] }) {
  const [a, setA] = useState(rows[0].id),
    [b, setB] = useState(rows[1].id);
  const left = rows.find((r) => r.id === a)!,
    right = rows.find((r) => r.id === b)!;
  return (
    <>
      <div className="eyebrow">CONFIGURATION COMPARISON / DEMO</div>
      <h1>Choose with context.</h1>
      <div className="filters">
        {[
          [a, setA, "Configuration A"],
          [b, setB, "Configuration B"],
        ].map(([value, setter, label], i) => (
          <label key={i}>
            {label as string}
            <select
              value={value as string}
              onChange={(e) => (setter as (s: string) => void)(e.target.value)}
            >
              {rows.map((r) => (
                <option value={r.id} key={r.id}>
                  {r.config.label}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <section className="panel">
        <h2>{(left.score - right.score).toFixed(1)} points · A minus B</h2>
        <p className="caption">
          Synthetic examples. A ranking difference is not proof of a
          statistically meaningful advantage. A single routing task controls 20%
          of the index.
        </p>
        <table>
          <thead>
            <tr>
              <th>Metric</th>
              <th>A</th>
              <th>B</th>
            </tr>
          </thead>
          <tbody>
            {[
              [
                "Engineering Index",
                left.score.toFixed(1),
                right.score.toFixed(1),
              ],
              [
                "95% interval",
                `${left.ci.lower.toFixed(1)}–${left.ci.upper.toFixed(1)}`,
                `${right.ci.lower.toFixed(1)}–${right.ci.upper.toFixed(1)}`,
              ],
              ["Harness", left.config.harness.id, right.config.harness.id],
              ["Reasoning", left.config.reasoning, right.config.reasoning],
              [
                "Cost / merge",
                `$${left.costPerMerge?.toFixed(2)}`,
                `$${right.costPerMerge?.toFixed(2)}`,
              ],
              ...Object.keys(left.categories).map((k) => [
                k,
                left.categories[k as keyof typeof left.categories].toFixed(1),
                right.categories[k as keyof typeof right.categories].toFixed(1),
              ]),
            ].map(([label, a, b]) => (
              <tr key={label}>
                <td>{label}</td>
                <td>{a}</td>
                <td>{b}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
