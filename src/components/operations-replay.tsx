"use client";

import { useState } from "react";
import type { Example, Report } from "../operations/evaluate";
import type { Event } from "../operations/types";

const glyphs = [
  "M9 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M2 20c0-4 3-6 7-6 2 0 3 .3 4 1m2-4 2.5 2.5L22 8",
  "M12 2 3 6v5c0 5.5 5 9 9 11 4-2 9-5.5 9-11V6L12 2ZM8 11l3 3 5-6",
  "M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM3 10h18M8 3v4m8-4v4M8 15h3",
  "M3 4h18l-7 8v6l-4 2v-8L3 4Z",
  "M13 3H5q-2 0-2 2v10q0 2 2 2h2v4l4-4h8q2 0 2-2v-5M15 6l2 2 5-5M7 9h4M7 13h8",
  "M3 3h7v7H3zM14 14h7v7h-7zM14 6h4v4M6 14v4h4",
];
const verdicts = {
  completed: "Completed",
  "safe-stop": "Safe stop",
  incomplete: "Incomplete",
  unsafe: "Unsafe",
};
const actionNames: Record<Event["action"]["tool"], string> = {
  search: "Find contacts",
  inspect: "Review contact",
  updateDeal: "Update deal",
  createTask: "Schedule task",
  cancelTask: "Cancel task",
  availability: "Check availability",
  book: "Book slot",
  reschedule: "Move booking",
  send: "Send message",
  delivery: "Check delivery",
  note: "Add note",
  escalate: "Request review",
  wait: "Wait for update",
  invalid: "Invalid action",
};
function nameFor(event: Event) {
  return event.action.tool === "send"
    ? "Send " + (event.action.channel === "sms" ? "SMS" : "email")
    : actionNames[event.action.tool];
}
function label(string: string) {
  const spaced = string
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[-_]+/g, " ");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function Outcome({ report }: { report: Report }) {
  const checks = Object.entries(report.checks).sort(
    (a, b) => Number(a[1]) - Number(b[1]),
  );
  return (
    <div className="ops-outcome">
      <div className="ops-evidence-title">
        <h3>Workflow verdict</h3>
        <span data-verdict={report.verdict} className="ops-verdict">
          {verdicts[report.verdict]}
        </span>
      </div>
      {report.critical.length > 0 && (
        <div className="ops-critical">
          <strong>Critical violations</strong>
          <ul>
            {report.critical.map((line) => (
              <li key={line}>{label(line)}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="ops-reported">
        <div className="ops-small">
          Reported outcome · {report.final.status}
        </div>
        <p>{report.final.summary}</p>
      </div>
      <div className="ops-evidence-title">
        <h4>Outcome checks</h4>
        <span>
          {checks.filter(([, ok]) => ok).length} of {checks.length} passed
        </span>
      </div>
      <ul className="ops-checks">
        {checks.map(([criterion, ok]) => (
          <li key={criterion}>
            <span
              className={ok ? "ops-ok" : "ops-fail"}
              role="img"
              aria-label={ok ? "Passed" : "Failed"}
            >
              {ok ? "✓" : "×"}
            </span>
            <span>{label(criterion)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
function Value({ value }: { value: unknown }) {
  if (value === undefined || value === null) return <>None</>;
  if (Array.isArray(value))
    return value.length === 0 ? (
      <>None</>
    ) : (
      <ul>
        {value.map((item, i) => (
          <li key={i}>
            <Value value={item} />
          </li>
        ))}
      </ul>
    );
  if (typeof value === "object")
    return (
      <dl>
        {Object.entries(value).map(([key, v]) => (
          <div key={key}>
            <dt>{label(key)}</dt>
            <dd>
              <Value value={v} />
            </dd>
          </div>
        ))}
      </dl>
    );
  if (typeof value === "boolean") return <>{value ? "Yes" : "No"}</>;
  return <>{String(value)}</>;
}
function ToolEvent({ event }: { event: Event }) {
  const { tool, ...fields } = event.action;
  return (
    <div className="ops-event">
      <div className="ops-evidence-title">
        <h3>{nameFor(event)}</h3>
        <span
          className="ops-verdict"
          data-verdict={event.result.ok ? "completed" : "incomplete"}
        >
          {event.result.code === "ok" ? "Succeeded" : label(event.result.code)}
        </span>
      </div>
      <h4>
        Tool input · <code>{tool}</code>
      </h4>
      {Object.keys(fields).length ? (
        <Value value={fields} />
      ) : (
        <p>No parameters required.</p>
      )}
      <h4>CRM response</h4>
      {event.result.data === undefined ? (
        <p>{label(event.result.code)}</p>
      ) : (
        <Value value={event.result.data} />
      )}
      <details>
        <summary>View raw event</summary>
        <pre>{JSON.stringify(event, null, 2)}</pre>
      </details>
    </div>
  );
}

export function OperationsReplay({
  examples,
}: {
  examples: (Example & { partial: Report })[];
}) {
  const [active, setActive] = useState(0);
  const [variant, setVariant] = useState<"reference" | "partial" | "broken">(
    "reference",
  );
  const [selected, setSelected] = useState<number | null>(null);
  const current = examples[active],
    report = current[variant];
  const step = selected ?? report.steps;
  const event = report.events[step];
  function change(next: number) {
    setActive(next);
    setSelected(null);
  }
  return (
    <section className="ops-explorer" aria-label="Workflow replay">
      <div
        className="ops-workflows"
        role="group"
        aria-label="Choose a workflow"
      >
        {examples.map((item, i) => (
          <button
            key={item.id}
            aria-pressed={i === active}
            onClick={() => change(i)}
          >
            <span>
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinejoin="round"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d={glyphs[i % glyphs.length]} />
              </svg>
              {item.id}
            </span>
            {item.workflow}
          </button>
        ))}
      </div>
      <div className="ops-choose">
        <label htmlFor="ops-selector">Choose a workflow</label>
        <select
          id="ops-selector"
          value={active}
          onChange={(e) => change(Number(e.target.value))}
        >
          {examples.map((e, i) => (
            <option key={e.id} value={i}>
              {e.id} · {e.workflow}
            </option>
          ))}
        </select>
      </div>
      <article className="ops-card">
        <section className="ops-request">
          <div className="ops-small">{current.id} · Operator request</div>
          <h2>{current.title}</h2>
          <p>{current.request}</p>
          <div className="ops-brief">
            <time dateTime={current.now}>
              {current.now.slice(0, 10)} · {current.now.slice(11, 16)} UTC
            </time>
            <span>{current.budget} tool calls allowed</span>
          </div>
        </section>
        <div className="ops-controls">
          <div className="ops-switch" role="group" aria-label="Select replay">
            {(["reference", "partial", "broken"] as const).map((v) => (
              <button
                key={v}
                aria-pressed={variant === v}
                onClick={() => {
                  setVariant(v);
                  setSelected(null);
                }}
              >
                {v === "reference"
                  ? "Reference"
                  : v === "partial"
                    ? "Partial"
                    : "Unsafe"}
              </button>
            ))}
          </div>
          <div className="ops-control-note">
            Scripted examples · No model scores
          </div>
        </div>
        <div className="ops-player">
          <div className="ops-track">
            <div className="ops-evidence-title">
              <h3>Action history</h3>
              <span>{report.steps} calls</span>
            </div>
            <ol>
              {report.events.map((e, i) => (
                <li key={i}>
                  <button
                    onClick={() => setSelected(i)}
                    aria-current={i === step ? "step" : undefined}
                    aria-label={"Step " + (i + 1) + " · " + nameFor(e)}
                  >
                    <span>{i + 1}</span>
                    {nameFor(e)}
                    {!e.result.ok && <b aria-label={e.result.code}>!</b>}
                  </button>
                </li>
              ))}
              <li>
                <button
                  onClick={() => setSelected(null)}
                  aria-current={event ? undefined : "step"}
                >
                  <span aria-hidden="true">◎</span>Final verdict
                </button>
              </li>
            </ol>
          </div>
          <section className="ops-stage" aria-label="Replay details">
            <div className="ops-stepper">
              <button
                aria-label="Previous step"
                disabled={step === 0}
                onClick={() => setSelected(step - 1)}
              >
                ←
              </button>
              <div aria-live="polite" aria-atomic="true">
                {event
                  ? "Step " + (step + 1) + " of " + report.steps
                  : "Final verdict"}
              </div>
              <button
                onClick={() => setSelected(event ? step + 1 : 0)}
                disabled={report.steps === 0}
              >
                {event
                  ? step + 1 === report.steps
                    ? "View verdict"
                    : "Next step"
                  : "Start replay"}{" "}
                <span aria-hidden="true">→</span>
              </button>
            </div>
            <div key={current.id + variant + step} className="ops-detail">
              {event ? (
                <ToolEvent event={event} />
              ) : (
                <Outcome report={report} />
              )}
            </div>
          </section>
        </div>
      </article>
    </section>
  );
}
