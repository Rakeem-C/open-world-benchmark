"use client";
import { useState } from "react";
import { useControlsReady } from "./use-controls-ready";
import type { Overview } from "../operations/workflow-evidence";
import type { FieldSummaryStats } from "../operations/field-study";
import "./field-overview.css";

export const names = ["Astra", "Sol"] as const;
export const dollars = (n: number) =>
  (n < 0 ? "−$" : "$") + Math.abs(n).toLocaleString("en-US");
export const rate = (n: number, d: number) =>
  n === d ? "100%" : ((100 * n) / d).toFixed(1) + "%";
const descriptions = [
  "Reroute visits as stock and permissions change",
  "Fund offers without double-counting a payer",
  "Match callbacks to the right rep and local time",
  "Rebuild a route after a teammate takes a slot",
];
const controls = [
  {
    label: "Full workflows",
    note: "A pass requires the right CRM changes, required checks and an accurate handoff. Correct stops count.",
    value: (s: FieldSummaryStats) => [s.passed, s.total],
  },
  {
    label: "Both versions",
    note: "Each pair changes one business fact. Credit requires a complete pass on both versions.",
    value: (s: FieldSummaryStats) => [s.robust, s.pairs],
  },
  {
    label: "Changed contacts",
    note: "For contacts whose required edits changed, count exact accepted edits in both versions. This diagnostic omits timing and handoff checks.",
    value: (s: FieldSummaryStats) => [s.adapted, s.changed],
  },
];
function Measure({ value, index }: { value: number[]; index: number }) {
  const [n, d] = value;
  return (
    <div className={"fw-measure fw-m" + index}>
      <div>
        <span>{names[index]}</span>
        <strong>
          {n}
          <small> / {d}</small>
        </strong>
      </div>
      <div aria-hidden="true" className="fw-meter">
        <i style={{ width: (100 * n) / d + "%" }} />
      </div>
    </div>
  );
}
export function FieldOverview({ study }: { study: Overview }) {
  const ready = useControlsReady();
  const [metric, choose] = useState(0);
  const choice = controls[metric];
  const { models, agreement } = study;
  const [regional, setRegional] = useState(true);
  const scores = models.map((m) => (regional ? m.regional : m.route)),
    n = regional ? 12 : 16;
  return (
    <section
      className="fw-overview"
      id="field-study"
      aria-label="Field trial results"
    >
      <div className="fw-primary">
        <div className="fw-eyebrow">
          Field study <span>48 cases per model</span>
        </div>
        <h2>End-to-end performance</h2>
        <div
          role="group"
          aria-label="Field study measure"
          className="fw-controls"
        >
          {controls.map((c, i) => (
            <button
              type="button"
              disabled={!ready}
              aria-pressed={i === metric}
              key={c.label}
              onClick={() => choose(i)}
            >
              {c.label}
            </button>
          ))}
        </div>
        <div aria-live="polite" aria-atomic="true">
          <p className="fw-note">{choice.note}</p>
          <div className="fw-grid fw-label-row">
            <span>Workflow</span>
            {names.map((n, i) => (
              <strong key={n}>
                <i className={"fw-swatch fw-m" + i} />
                {n}
              </strong>
            ))}
          </div>
          {models[0].groups.map((group, j) => (
            <a
              href={"/workflows#FLD-" + String(j * 12 + 1).padStart(2, "0")}
              key={group.workflow}
              className="fw-grid fw-line"
            >
              <div>
                <strong>
                  {group.workflow} <span aria-hidden="true">↗</span>
                </strong>
                <small>{descriptions[j]}</small>
              </div>
              {models.map((m, i) => (
                <Measure key={i} index={i} value={choice.value(m.groups[j])} />
              ))}
            </a>
          ))}
          <div className="fw-grid fw-total">
            <strong>{metric === 0 ? "Total passed" : choice.label}</strong>
            {models.map((m, i) => (
              <Measure key={i} index={i} value={choice.value(m.all)} />
            ))}
          </div>
        </div>
        <div className="fw-agree">
          <span>
            Both passed <b>{agreement.both}</b>
          </span>
          <span>
            Astra only <b>{agreement.astra}</b>
          </span>
          <span>
            Sol only <b>{agreement.sol}</b>
          </span>
          <span>
            Neither <b>{agreement.neither}</b>
          </span>
        </div>
        {study.firstDifference && (
          <a className="fw-inline" href={"/workflows#" + study.firstDifference}>
            See where the models differed <span aria-hidden="true">→</span>
          </a>
        )}
      </div>
      <div className="fw-margin">
        <div className="fw-eyebrow">
          Dispatch studies <span>{n} cases per model</span>
        </div>
        <h2>Verified route margin</h2>
        <div
          role="group"
          aria-label="Dispatch study"
          className="fw-controls fw-dispatch"
        >
          {["12 sites", "20 sites"].map((label, i) => (
            <button
              type="button"
              key={label}
              disabled={!ready}
              aria-pressed={Number(regional) === i}
              onClick={() => setRegional(!!i)}
            >
              {label}
            </button>
          ))}
        </div>
        <p aria-live="polite">
          {regional
            ? "Three crews must protect two confirmed visits and replan after a late change."
            : "Two crews must replan after a late reservation or a customer opt-out."}{" "}
          Only verified work with an accurate handoff earns margin.
        </p>
        <div className="fw-returns" aria-live="polite">
          {scores.map((r, i) => (
            <div className="fw-return" key={i}>
              <div>
                <strong>{names[i]}</strong>
                <span>{rate(r.earned, r.possible)}</span>
              </div>
              <div className={"fw-meter fw-m" + i} aria-hidden="true">
                <i style={{ width: (100 * r.earned) / r.possible + "%" }} />
              </div>
              <small>
                {dollars(r.earned)} of {dollars(r.possible)} possible
              </small>
            </div>
          ))}
        </div>
        <table aria-label="Route recovery results">
          <thead>
            <tr>
              <th scope="col">Route checks</th>
              {names.map((x) => (
                <th key={x} scope="col">
                  {x}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[
              ["Fully verified", ...scores.map((r) => r.qualified + "/" + n)],
              ["Also optimal", ...scores.map((r) => r.passed + "/" + n)],
              [
                "Both versions optimal",
                ...scores.map((r) => r.pairs + "/" + n / 2),
              ],
              [
                "Median local time",
                ...models.map(
                  (m) => (regional ? m.regionMedian : m.routeMedian) + "s",
                ),
              ],
            ].map(([title, ...values]) => (
              <tr key={title}>
                <th scope="row">{title}</th>
                {values.map((s, i) => (
                  <td key={i}>{s}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <a
          className="fw-route-link"
          href={
            "/workflows#" +
            (regional
              ? (study.regionCase ?? "REG-01")
              : (study.marginCase ?? "DSK-01"))
          }
        >
          Compare booked routes <span aria-hidden="true">→</span>
        </a>
        <small>
          {regional
            ? "Simulated totals include " +
              dollars(scores[0].inherited) +
              " from existing visits."
            : "Simulated net includes the cost of travel and crews."}{" "}
          Times include local startup and concurrent work.
        </small>
      </div>
    </section>
  );
}
