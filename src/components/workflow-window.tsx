"use client";

import { useState } from "react";
import { useControlsReady } from "./use-controls-ready";
import {
  withinWindow,
  type WindowUnit,
  type Observation,
} from "../operations/workflow-window";
import { dollars, names } from "./field-overview";
import "./workflow-window.css";

const tracks = ["Field operations", "12-site dispatch", "20-site dispatch"];
export function WorkflowWindow({ series }: { series: Observation[][] }) {
  const ready = useControlsReady();
  const [track, pick] = useState(0);
  const [unit, measure] = useState<WindowUnit>("seconds");
  const [limit, set] = useState<number | null>(null);
  const cases = series[track];
  const max = Math.max(1, ...cases.flatMap((c) => c.rows.map((r) => r[unit])));
  const step = unit === "seconds" ? 10 : 5;
  const end = Math.ceil(max / step) * step;
  const selected = Math.min(end, limit ?? end);
  const summary = withinWindow(cases, unit, selected);
  const suffix = unit === "seconds" ? "s" : " calls";
  const full = selected === end;
  return (
    <section
      className="ww"
      id="completion-window"
      aria-label="Workflow efficiency"
    >
      <div className="ww-heading">
        <div>
          <div className="fw-eyebrow">Observed efficiency</div>
          <h2>How soon did the work finish?</h2>
        </div>
        <div className="ww-pickers">
          <select
            disabled={!ready}
            aria-label="Efficiency study"
            value={track}
            onChange={(e) => {
              pick(Number(e.target.value));
              set(null);
            }}
          >
            {tracks.map((t, i) => (
              <option key={t} value={i}>
                {t}
              </option>
            ))}
          </select>
          <div
            className="fw-controls"
            role="group"
            aria-label="Efficiency measure"
          >
            {(["seconds", "steps"] as const).map((n, i) => (
              <button
                type="button"
                key={n}
                disabled={!ready}
                aria-pressed={unit === n}
                onClick={() => {
                  measure(n);
                  set(null);
                }}
              >
                {i ? "Tool calls" : "Local time"}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="ww-grid">
        <div className="ww-plot">
          <div className="ww-heading ww-cap">
            <label htmlFor="ww-max">
              Strict passes by {selected}
              {suffix}
            </label>
            <button
              type="button"
              disabled={!ready || full}
              onClick={() => set(null)}
            >
              Reset
            </button>
          </div>
          <div className="ww-chart">
            <div className="ww-y" aria-hidden="true">
              <b>{cases.length}</b>
              <b>{cases.length / 2}</b>
              <b>0</b>
            </div>
            <div>
              <svg
                viewBox="0 0 500 142"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                {[1, 70, 140].map((y) => (
                  <path
                    key={y}
                    d={"M0 " + y + "H500"}
                    stroke="#d4e2da"
                    strokeDasharray={y === 70 ? "4 4" : ""}
                  />
                ))}
                {summary.rows.map((r, i) => {
                  const pts = r.values
                    .map(
                      (n, j) =>
                        "H" +
                        (500 * n) / end +
                        "V" +
                        (140 - (138 * (j + 1)) / cases.length),
                    )
                    .join("");
                  return (
                    <path
                      key={i}
                      className={"fw-m" + i}
                      d={"M0 140" + pts + "H500"}
                      fill="none"
                      stroke="var(--mark)"
                      strokeDasharray={i ? "6 4" : ""}
                      strokeWidth="2.7"
                      vectorEffect="non-scaling-stroke"
                    />
                  );
                })}
                <rect
                  x={(500 * selected) / end}
                  width={500 * (1 - selected / end)}
                  y={0}
                  height={142}
                  fill="white"
                  opacity=".73"
                />
                <path
                  d={"M" + (500 * selected) / end + " 0V142"}
                  stroke="#294337"
                  vectorEffect="non-scaling-stroke"
                  strokeWidth="1.6"
                />
              </svg>
              <input
                id="ww-max"
                disabled={!ready}
                aria-label={
                  unit === "seconds"
                    ? "Show passes within local seconds"
                    : "Show passes within tool calls"
                }
                type="range"
                min={0}
                max={end}
                value={selected}
                onChange={(e) => set(Number(e.target.value))}
                aria-valuetext={selected + suffix}
              />
              <div className="ww-axis" aria-hidden="true">
                <span>0</span>
                <span>
                  {end / 2}
                  {suffix}
                </span>
                <span>
                  {end}
                  {suffix}
                </span>
              </div>
            </div>
          </div>
        </div>
        <div className="ww-metrics">
          <table aria-label="Efficiency by model">
            <thead>
              <tr>
                <th scope="col">Measure</th>
                {names.map((n, i) => (
                  <th key={n} className={"fw-m" + i} scope="col">
                    <i />
                    {n}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody aria-live="polite" aria-atomic="true">
              <tr>
                <th scope="row">Within limit</th>
                {summary.rows.map((r, i) => (
                  <td className={"fw-m" + i} key={i}>
                    <strong>{r.completed}</strong> / {cases.length}
                  </td>
                ))}
              </tr>
              {track !== 0 && (
                <tr>
                  <th scope="row">Verified net</th>
                  {summary.rows.map((r, i) => (
                    <td key={i}>{dollars(r.earned ?? 0)}</td>
                  ))}
                </tr>
              )}
              <tr>
                <th scope="row">Median, all runs</th>
                {summary.rows.map((r, i) => (
                  <td key={i}>
                    {r.p50}
                    {suffix}
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row">90th percentile</th>
                {summary.rows.map((r, i) => (
                  <td key={i}>
                    {r.p90}
                    {suffix}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
          <p>
            Of the {summary.shared} cases both passed, Astra{" "}
            {unit === "seconds" ? "finished sooner" : "used fewer calls"} in{" "}
            {summary.wins[0]} and Sol in {summary.wins[1]}.
            {summary.tie > 0 ? " They tied on " + summary.tie + "." : ""}
          </p>
        </div>
      </div>
      <p className="ww-note">
        Move the slider to count verified finishes within a window. The original
        scores stay fixed.{" "}
        {unit === "seconds"
          ? "These locally measured times include startup and concurrent work. They cannot predict production latency."
          : "Calls include reads, writes, waits and delivery checks. A valid finish is free."}
      </p>
      <a className="fw-inline" href="/workflows/calls">
        Compare calls by workflow <span aria-hidden="true">→</span>
      </a>
    </section>
  );
}
