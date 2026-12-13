"use client";
import { useState } from "react";
import { useControlsReady } from "./use-controls-ready";
import { names } from "./field-overview";
import {
  callComparison,
  callCurve,
  type CallPair,
} from "../operations/usage-window";

const n = (x: number) => x.toLocaleString("en-US");
const modes = ["Both follow-up rounds", "Round 2", "Round 3"];
function ScopeTable({ cases, extra }: { cases: CallPair[]; extra: number }) {
  return (
    <details className="cu-list">
      <summary>Inspect {cases.length} comparisons and replays</summary>
      <p>
        “Within” and “Over” compare each passing run with the selected
        allowance. A miss stays a miss at every setting. Select a case to open
        the trial explorer or the JSON link to inspect the exact round.
      </p>
      <table aria-label="Calls by case">
        <thead>
          <tr>
            {["Case", "Plan", ...names, "Trace"].map((label) => (
              <th scope="col" key={label}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cases.map((c) => {
            const suffix = c.round === 1 ? "" : "-r" + c.round;
            return (
              <tr key={c.id + suffix}>
                <th scope="row">
                  <a href={"/workflows#" + c.id}>{c.id}</a>
                  {suffix && <small> · Run {c.round}</small>}
                </th>
                <td>{c.reference}</td>
                {c.rows.map((r) => (
                  <td key={r.model}>
                    {r.calls}
                    <small className={!r.passed ? "cu-miss" : ""}>
                      {r.passed
                        ? r.calls <= c.reference + extra
                          ? "Within"
                          : "Over"
                        : "Miss"}
                    </small>
                  </td>
                ))}
                <td>
                  <a
                    href={"/workflows/replay/" + c.id + suffix}
                    aria-label={"JSON for " + c.id + ", run " + c.round}
                  >
                    JSON
                  </a>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </details>
  );
}

export function CallBreakdown({ pairs }: { pairs: CallPair[] }) {
  const [scope, choose] = useState("all"),
    [extra, setExtra] = useState(0);
  const ready = useControlsReady();
  const primary = pairs.filter((c) => c.round === 1);
  const follow = scope.startsWith("repeat");
  const subset = follow
    ? pairs.filter(
        (c) =>
          c.round > 1 && (scope === "repeat" || scope === "repeat" + c.round),
      )
    : primary.filter((c) => scope === "all" || scope === c.workflow);
  const result = callComparison(subset, extra);
  const curve = callCurve(subset),
    end = curve.length - 1;
  const { total, models, shared, reference, tie } = result;
  const metrics = [
    ["All calls", ...models.map((m) => m.calls)],
    ["First contact reads", ...models.map((m) => m.counts.first)],
    ["Repeat · unchanged", ...models.map((m) => m.counts.unchanged)],
    ["Repeat · changed", ...models.map((m) => m.counts.changed)],
    ["Searches", ...models.map((m) => m.counts.search)],
    ["Calendar checks", ...models.map((m) => m.counts.availability)],
    ["Delivery checks", ...models.map((m) => m.counts.delivery)],
    ["Waits", ...models.map((m) => m.counts.wait)],
    ["Write attempts", ...models.map((m) => m.counts.write)],
    [
      "Invalid calls or failed inspections",
      ...models.map((m) => m.counts.failed + m.counts.invalid),
    ],
  ] as [string, number, number][];
  const axis = (i: number) => (i * 500) / Math.max(1, end);
  const height = (value: number) => 156 - (150 * value) / total;
  const compare = models[0].calls - models[1].calls;
  return (
    <>
      <div className="cu-filter">
        <label>
          Workflow and round
          <select
            disabled={!ready}
            value={scope}
            onChange={(e) => {
              choose(e.target.value);
              setExtra(0);
            }}
          >
            <optgroup label="First attempts">
              <option value="all">All first attempts</option>
              {[...new Set(primary.map((c) => c.workflow))].map((name) => (
                <option key={name}>{name}</option>
              ))}
            </optgroup>
            <optgroup label="Dispatch follow-up">
              {modes.map((m, i) => (
                <option key={m} value={["repeat", "repeat2", "repeat3"][i]}>
                  {m}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        <span>
          {follow ? "Dispatch follow-up" : "First attempts"} · {total} runs per
          model
        </span>
      </div>
      <div className="cu-cards">
        <section className="cu-card">
          <h2>Passes within a call allowance</h2>
          <p>
            Each case has a working reference plan. Move the slider to see how
            many runs passed with up to that many calls above their plan.
          </p>
          <div className="cu-numbers" aria-live="polite" aria-atomic="true">
            {models.map((m, i) => (
              <div key={i} className={"fw-m" + i}>
                <span>
                  <i />
                  {names[i]}
                </span>
                <strong>{m.within}</strong> / {total}
              </div>
            ))}
          </div>
          <div className="cu-plot">
            <div className="cu-y" aria-hidden="true">
              <span>{total}</span>
              <span>{total / 2}</span>
              <span>0</span>
            </div>
            <div>
              <svg
                aria-hidden="true"
                viewBox="0 0 500 160"
                preserveAspectRatio="none"
              >
                {[6, 81, 156].map((y) => (
                  <path
                    key={y}
                    d={"M0 " + y + "H500"}
                    stroke="#d8e4dd"
                    strokeDasharray={y === 156 ? "" : "4 4"}
                  />
                ))}
                {models.map((m, i) => (
                  <path
                    key={i}
                    className={"fw-m" + i}
                    d={
                      "M0 " +
                      height(m.atReference) +
                      curve
                        .slice(1)
                        .map((v, j) => "H" + axis(j + 1) + "V" + height(v[i]))
                        .join("") +
                      "H500"
                    }
                    fill="none"
                    stroke="var(--mark)"
                    strokeWidth={3}
                    strokeDasharray={i ? "6 4" : ""}
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
                <path
                  d={"M" + axis(extra) + " 0V160"}
                  stroke="#556e61"
                  strokeWidth={1.5}
                />
                {models.map((m, i) => (
                  <circle
                    key={i}
                    className={"fw-m" + i}
                    cx={axis(extra)}
                    cy={height(m.within)}
                    r={5 - i}
                    fill="var(--mark)"
                    stroke="white"
                    strokeWidth={1.5}
                  />
                ))}
              </svg>
              <input
                id="cu-extra"
                type="range"
                min={0}
                max={end}
                step={1}
                disabled={!ready || end === 0}
                value={extra}
                aria-label="Calls above each reference plan"
                aria-valuetext={
                  extra === 0 ? "Reference only" : extra + " additional calls"
                }
                onChange={(e) => setExtra(Number(e.target.value))}
              />
              <div className="cu-scale">
                <span>Reference</span>
                <span>+{end} calls</span>
              </div>
            </div>
          </div>
          <div className="cu-adjust">
            <label htmlFor="cu-extra">
              {extra === 0
                ? "Reference calls only"
                : "Reference + " + extra + (extra === 1 ? " call" : " calls")}
            </label>
            <button
              type="button"
              disabled={!ready}
              onClick={() => setExtra(extra === end ? 0 : end)}
            >
              {extra === end ? "Reset" : "Show all"}
            </button>
          </div>
          <p>
            The reference includes every required check. A valid final report
            costs no calls. A different budget could change how a model works.
          </p>
        </section>
        <section className="cu-card cu-match">
          <h2>Calls when both passed</h2>
          <p>
            This table includes the {shared} of {total} comparisons where both
            models passed.{" "}
            {compare === 0
              ? "They used the same number of calls."
              : names[compare < 0 ? 0 : 1] +
                " used " +
                n(Math.abs(compare)) +
                " fewer calls."}{" "}
            Moving the slider leaves this comparison unchanged.
          </p>
          <table aria-label="Tool types on shared passes">
            <thead>
              <tr>
                <th scope="col">Call type</th>
                {names.map((name) => (
                  <th scope="col" key={name}>
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {metrics.map(([metric, a, b]) => (
                <tr key={metric}>
                  <th scope="row">{metric}</th>
                  <td>{n(a)}</td>
                  <td>{n(b)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="cu-wins">
            Astra used fewer calls in {models[0].wins} runs, Sol in{" "}
            {models[1].wins}. They tied in {tie}. The reference plans used{" "}
            {n(reference)} calls in total.
          </p>
        </section>
      </div>
      <div className="cu-context">
        <strong>Why recheck an unchanged record?</strong> A teammate can take a
        slot or a customer can withdraw permission. Some workflows require a
        fresh inspection after release. We compare each full contact record with
        its last successful inspection in that run. An unchanged result can
        still be essential.
      </div>
      <ScopeTable cases={subset} extra={extra} />
    </>
  );
}
