"use client";
import { useState } from "react";
import Link from "next/link";
import type { DemoRow } from "../data/demo";
import { pareto } from "../core/pareto";
const labels = {
  "software-engineering": "Software engineering",
  "architecture-evolution": "Architecture & evolution",
  "agentic-execution": "Agentic execution",
  "review-safety": "Review & safety",
};
type Sort =
  "score" | "mergeRate" | "costPerMerge" | "tokensPerMerge" | "medianSeconds";
export function Dashboard({ rows }: { rows: DemoRow[] }) {
  const [search, setSearch] = useState(""),
    [reasoning, setReasoning] = useState("all"),
    [track, setTrack] = useState("all"),
    [sort, setSort] = useState<Sort>("score"),
    [ascending, setAscending] = useState(false),
    [resource, setResource] = useState<
      "costPerMerge" | "tokensPerMerge" | "medianSeconds"
    >("costPerMerge");
  const filtered = rows.filter(
    (r) =>
      r.config.label.toLowerCase().includes(search.toLowerCase()) &&
      (reasoning === "all" || r.config.reasoning === reasoning) &&
      (track === "all" || r.config.track === track),
  );
  const shown = [...filtered].sort(
    (a, b) =>
      ((a[sort] ?? Infinity) - (b[sort] ?? Infinity)) * (ascending ? 1 : -1),
  );
  const ranked = [...filtered].sort((a, b) => b.score - a.score),
    frontier = pareto(
      filtered.map((r) => ({
        id: r.id,
        score: r.score,
        resource: r[resource],
      })),
    );
  function changeSort(next: Sort) {
    if (sort === next) setAscending(!ascending);
    else {
      setSort(next);
      setAscending(next !== "score" && next !== "mergeRate");
    }
  }
  const maxX = Math.max(1, ...filtered.map((r) => r[resource] ?? 0));
  return (
    <>
      <p className="caption">
        <Link href="/engineering">Coverage limits ↗</Link> ·{" "}
        {rows[0].ci.singletonStrata.length} groups have only one task. Intervals
        cannot capture task variation within them.
      </p>
      <div className="eyebrow">AN ENGINEERING INDEX / 0.1.0</div>
      <div className="title-row">
        <div>
          <h1>Engineering leaderboard</h1>
          <p className="lead">
            Explore how synthetic configurations compare on CRM engineering
            tasks.
          </p>
        </div>
        <Link className="button" href="/compare">
          Compare configurations ↗
        </Link>
      </div>
      <div className="stats">
        <Stat label="Calibration tasks" value="10" note="Awaiting validation" />
        <Stat
          label="Configurations"
          value={String(rows.length)}
          note="Synthetic examples"
        />
        <Stat
          label="Demo runs"
          value={String(rows.length * 30)}
          note="3 attempts per task"
        />
        <Stat
          label="Core categories"
          value="4"
          note="Quality, separate from cost"
        />
      </div>
      <div className="section-heading">
        <h2>Configuration leaderboard</h2>
        <span className="badge">Synthetic · 95% intervals</span>
      </div>
      <div className="filters">
        <label>
          Search
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Model or harness…"
          />
        </label>
        <label>
          Reasoning
          <select
            value={reasoning}
            onChange={(e) => setReasoning(e.target.value)}
          >
            <option value="all">All reasoning levels</option>
            {["medium", "high", "xhigh"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          Track
          <select value={track} onChange={(e) => setTrack(e.target.value)}>
            <option value="all">All tracks</option>
            {["controlled", "full-system", "orchestration"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <button
          onClick={() => {
            setSearch("");
            setReasoning("all");
            setTrack("all");
          }}
        >
          Reset filters
        </button>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Configuration</th>
              {(
                [
                  ["score", "Engineering Index"],
                  ["mergeRate", "Merge rate"],
                  ["costPerMerge", "Cost / merge"],
                  ["tokensPerMerge", "Tokens / merge"],
                  ["medianSeconds", "Median time"],
                ] as const
              ).map(([key, label]) => (
                <th
                  key={key}
                  aria-sort={
                    sort === key
                      ? ascending
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                >
                  <button onClick={() => changeSort(key)}>
                    {label} {sort === key ? (ascending ? "↑" : "↓") : "↕"}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={r.id}>
                <td className="muted">{i + 1}</td>
                <td>
                  <Link
                    className="config-name"
                    href={`/configurations/${r.id}`}
                  >
                    {r.config.label}
                  </Link>
                  <small>
                    {r.config.track} · Browser + terminal · Demo data
                  </small>
                </td>
                <td>
                  <strong className="score">{r.score.toFixed(1)}</strong>
                  <small>
                    {r.ci.lower.toFixed(1)}–{r.ci.upper.toFixed(1)}
                  </small>
                </td>
                <td>{((r.mergeRate ?? 0) * 100).toFixed(0)}%</td>
                <td>${r.costPerMerge?.toFixed(2) ?? "—"}</td>
                <td>
                  {r.tokensPerMerge
                    ? `${(r.tokensPerMerge / 1000).toFixed(0)}k`
                    : "—"}
                </td>
                <td>{(r.medianSeconds / 60).toFixed(1)} min</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && (
          <p className="empty">No configurations match these filters.</p>
        )}
      </div>
      <div className="grid-two">
        <section className="panel">
          <div className="section-heading">
            <h2>Engineering capability</h2>
            <span className="muted">0–100</span>
          </div>
          <div className="bars">
            {ranked.map((r) => (
              <div className="bar-row" key={r.id}>
                <span>
                  {r.config.model} · {r.config.reasoning}
                </span>
                <div className="bar-track">
                  <div className="bar" style={{ width: `${r.score}%` }} />
                </div>
                <b>{r.score.toFixed(1)}</b>
              </div>
            ))}
          </div>
          <p className="caption">
            Task means → weighted categories → Engineering Index. Cost has no
            effect on this score.
          </p>
        </section>
        <section className="panel">
          <div className="section-heading">
            <h2>Quality & efficiency</h2>
            <select
              aria-label="Efficiency resource"
              value={resource}
              onChange={(e) => setResource(e.target.value as typeof resource)}
            >
              <option value="costPerMerge">Cost / merge</option>
              <option value="tokensPerMerge">Tokens / merge</option>
              <option value="medianSeconds">Median time</option>
            </select>
          </div>
          <svg
            className="scatter"
            viewBox="0 0 500 230"
            role="img"
            aria-label="Engineering score versus resource consumption; green dots are Pareto efficient"
          >
            <path d="M45 15 V195 H480" fill="none" stroke="#cbd5d1" />
            {[0, 25, 50, 75, 100].map((y) => (
              <g key={y}>
                <line
                  x1="45"
                  x2="480"
                  y1={195 - y * 1.7}
                  y2={195 - y * 1.7}
                  stroke="#edf0ee"
                />
                <text x="10" y={199 - y * 1.7}>
                  {y}
                </text>
              </g>
            ))}
            {filtered.map((r, i) => (
              <g key={r.id}>
                <circle
                  cx={55 + ((r[resource] ?? 0) / maxX) * 400}
                  cy={195 - r.score * 1.7}
                  r="7"
                  fill={frontier.includes(r.id) ? "#087f5b" : "#96a8a0"}
                >
                  <title>{`${r.config.label}: ${r.score.toFixed(1)}, resource ${r[resource]?.toFixed(2)}`}</title>
                </circle>
                <text
                  x={55 + ((r[resource] ?? 0) / maxX) * 400}
                  y={195 - r.score * 1.7 + (i % 2 ? 23 : -12)}
                  textAnchor="middle"
                >
                  {i + 1}
                </text>
              </g>
            ))}
            <text x="180" y="225">
              Resource consumption →
            </text>
          </svg>
          <p className="caption">
            <span className="green">● Pareto efficient</span> · Numbers follow
            the filtered source configuration order.
          </p>
        </section>
      </div>
      <section className="panel">
        <div className="section-heading">
          <h2>Capability breakdown</h2>
          <Link href="/methodology">Scoring methodology ↗</Link>
        </div>
        <div className="category-grid">
          {Object.entries(labels).map(([key, label]) => (
            <div key={key}>
              <h3>{label}</h3>
              {ranked.slice(0, 3).map((r) => (
                <div className="mini-score" key={r.id}>
                  <span>
                    {r.config.model}
                    <small>{r.config.harness.id}</small>
                  </span>
                  <b>{r.categories[key as keyof typeof labels].toFixed(1)}</b>
                </div>
              ))}
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
export function Stat({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note: string;
}) {
  return (
    <div className="stat">
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{note}</small>
    </div>
  );
}
