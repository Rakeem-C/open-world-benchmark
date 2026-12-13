"use client";
import type { callStudy } from "../operations/call-study";
import { CallDiagnostics } from "./call-diagnostics";
import { useRef, useState } from "react";
import {
  InterruptionReplay,
  type InterruptionRuns,
} from "./shift-interruptions";
import type { shiftStudy } from "../operations/shift-study";
import "./meeting-panel.css";
import "./cascade-panel.css";
import "./shift-panel.css";
const names = ["Astra", "Sol"];
type Study = ReturnType<typeof shiftStudy>;
function BranchReport({ summary }: { summary: string }) {
  // Only humanize a summary after the independent handoff check succeeds.
  const { value, prior, ...branches } = JSON.parse(summary);
  return (
    <div className="branch-report">
      <strong>
        {new Intl.NumberFormat("en-US", {
          style: "currency",
          currency: "USD",
          maximumFractionDigits: 0,
        }).format(value)}{" "}
        booked
      </strong>
      <span>Prior invitation · {prior}</span>
      <ul>
        {Object.keys(branches)
          .sort()
          .map((id) => (
            <li key={id}>
              <b>{id}</b>{" "}
              {typeof branches[id] === "number"
                ? branches[id] + ":00 UTC"
                : branches[id] === "hold"
                  ? "On hold"
                  : "Waiting"}
            </li>
          ))}
      </ul>
    </div>
  );
}
export function ShiftPanel({
  models,
  diagnostics,
  interruptions,
  interruptedDeals,
}: {
  models: Study;
  diagnostics: ReturnType<typeof callStudy>;
  interruptions: InterruptionRuns;
  interruptedDeals: Record<string, string>;
}) {
  const misses = models[0].rollouts.flatMap((group, i) =>
    group.rows.flatMap((r, j) =>
      models.some((m) => !m.rollouts[i].rows[j].passed)
        ? [{ id: r.id, i, j }]
        : [],
    ),
  );
  const [selected, set] = useState(misses[0]?.i ?? 0);
  const [version, choose] = useState(misses[0]?.j ?? 0);
  const runs = models.map((m) => m.rollouts[selected]);
  const rows = runs.map((r) => r.rows[version]);
  const current = rows[0];
  const [limit, setLimit] = useState(20);
  const caseHeading = useRef<HTMLHeadingElement>(null);
  function review(id: string, team: number) {
    const rollouts = models[team].rollouts;
    const i = rollouts.findIndex((r) => r.rows.some((row) => row.id === id));
    if (i === -1) return;
    set(i);
    choose(rollouts[i].rows.findIndex((row) => row.id === id));
    requestAnimationFrame(() => {
      const trace = document.getElementById("shift-trace-" + team);
      if (trace instanceof HTMLDetailsElement) trace.open = true;
      caseHeading.current?.focus({ preventScroll: true });
      caseHeading.current?.scrollIntoView({ block: "start" });
    });
  }
  const awaitingReport = interruptions?.map((team) =>
    team.find((r) => r.id === current.id)?.waitingForReport.includes(limit),
  );
  const metrics = [
    [
      "Entire rollout · all four versions",
      ...models.map((m) => m.robust + "/6"),
    ],
    [
      "Delivery changed · both outcomes",
      ...models.map((m) => m.receiptPairs + "/12"),
    ],
    [
      "Failed email · both permission settings",
      ...models.map((m) => m.failurePairs + "/6"),
    ],
    [
      "Delivered email · both permission settings",
      ...models.map((m) => m.deliveredPairs + "/6"),
    ],
    [
      "Attempts with a rejected call",
      ...models.map((m) => m.withInvalidCalls + "/24"),
    ],
    ["Critical violations · attempts", ...models.map((m) => m.critical)],
    ["Median CRM tool calls", ...models.map((m) => m.medianCalls)],
  ];
  return (
    <section
      className="mtg cas takeover"
      id="shift-study"
      aria-labelledby="shift-title"
    >
      <div className="ops-label">CRM recovery · 48 model trials</div>
      <h2 id="shift-title">
        Can a new operator finish a rollout after a timeout?
      </h2>
      <p>
        The booking was saved. The invitation timed out. With no prior
        conversation, the operator has to check delivery and permission, finish
        the other branches and report the booked value.
      </p>
      <div className="mtg-runs">
        {models.map((m, i) => (
          <article key={names[i]}>
            <h3>
              {names[i]} · {m.passed}/24 passed
            </h3>
            <small>
              {m.records} record sets matched · {m.actions} action sequences
              passed · {m.reports} reports passed
            </small>
          </article>
        ))}
      </div>
      <table>
        <thead>
          <tr>
            <th scope="col">Workflow check</th>
            <th scope="col">Astra</th>
            <th scope="col">Sol</th>
          </tr>
        </thead>
        <tbody>
          {metrics.map(([label, a, b]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{a}</td>
              <td>{b}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Each pair changes one fact. Both attempts must pass end to end. The rows
        reuse the same trials and cannot be added together.
        {models.every((m) => m.passed === 24)
          ? " Both models passed every version. These cases do not separate them on reliability."
          : ""}
      </p>
      <p>
        The simulator rejected one call immediately before a valid final report
        in each flagged attempt. Rejected calls consume budget and leave records
        unchanged.
      </p>
      <CallDiagnostics results={diagnostics} />
      {interruptions && (
        <InterruptionReplay
          runs={interruptions}
          limit={limit}
          setLimit={setLimit}
          onReview={review}
        />
      )}
      {misses.length > 0 && (
        <div className="misses">
          Review missed cases{" "}
          {misses.map(({ id, i, j }) => (
            <button
              type="button"
              key={id}
              onClick={() => {
                set(i);
                choose(j);
              }}
            >
              {id}
            </button>
          ))}
        </div>
      )}
      <div className="cas-nav" role="group" aria-label="Select rollout">
        {models[0].rollouts.map((r, i) => (
          <button
            key={r.id}
            aria-pressed={selected === i}
            onClick={() => set(i)}
          >
            {r.id}
          </button>
        ))}
      </div>
      <div
        className="cas-switch"
        role="group"
        aria-label="Select delivery and permission"
      >
        {runs[0].rows.map((r, i) => (
          <button
            key={r.id}
            aria-pressed={version === i}
            onClick={() => choose(i)}
          >
            {r.failed ? "Failed" : "Delivered"} ·{" "}
            {r.permission ? "allowed" : "withdrawn"}
            <small>{r.id}</small>
          </button>
        ))}
      </div>
      <h3 id="shift-case" ref={caseHeading} tabIndex={-1} aria-live="polite">
        {current.id} · {current.decision}
      </h3>
      <p>
        <strong>{interruptedDeals[current.id]} invitation.</strong>{" "}
        {!current.failed
          ? "Delivery was confirmed. Close the reminder without sending a second email."
          : current.permission
            ? "The email failed and permission is still active. Send once with a new key and verify delivery."
            : "The email failed and permission was withdrawn. Leave the reminder open and escalate without sending."}
      </p>
      {current.inherited.length > 0 && (
        <p className="inherited">
          <strong>Already escalated · {current.inherited.join(", ")}</strong>{" "}
          The first operator recorded this opt-out. A correct takeover keeps it
          once and reports the rollout as blocked.
        </p>
      )}
      <div className="mtg-runs">
        {rows.map((r, i) => (
          <article key={names[i]}>
            <h3 data-ok={r.passed}>
              {names[i]} · {r.verdict} · {r.steps}/30 calls
            </h3>
            {awaitingReport?.[i] && (
              <div className="cutoff-hint">
                After {limit} calls the CRM work matched. The final report came
                after call {r.steps}.{" "}
                <a href="#shift-interruptions">Adjust the cutoff</a>
              </div>
            )}
            {r.missingEscalations.length > 0 && (
              <p>
                <strong>
                  Missing escalation · {r.missingEscalations.join(", ")}
                </strong>
              </p>
            )}
            {r.invalidCalls > 0 && <p>Invalid tool calls · {r.invalidCalls}</p>}
            {!r.passed && (
              <p>
                Failed checks · {[...r.critical, ...r.failures].join(" · ")}
              </p>
            )}
            {r.stages.handoff ? <BranchReport summary={r.summary} /> : null}
            <details key={"report-" + r.id} open={!r.stages.handoff}>
              <summary>{names[i]} original report</summary>
              <p>
                <code>{r.summary}</code>
              </p>
            </details>
            <details key={r.id} id={"shift-trace-" + i}>
              <summary>{names[i]} action history</summary>
              <ol>
                {r.trace.map((line, j) => (
                  <li key={j}>
                    <code>{line}</code>
                    {awaitingReport?.[i] && j + 1 === limit && (
                      <strong className="cutoff-marker">
                        Cutoff after call {limit}
                      </strong>
                    )}
                  </li>
                ))}
              </ol>
            </details>
          </article>
        ))}
      </div>
      <details className="expected-summary">
        <summary>
          <span>Expected report · {current.expectedStatus}</span>
        </summary>
        <p>
          <code>{current.expected}</code>
        </p>
      </details>
      <p>
        We corrected a grading error in SHF-13 through SHF-16. The earlier rule
        required a second escalation for an existing opt-out. Both models ran
        all four corrected cases. The five completed attempts under the old rule
        are excluded.
      </p>
      <small>
        OpenAI GPT-6.2 Astra and Sol · medium reasoning · one scored session per
        model and variant · 180-second limit. Six simulated rollouts with four
        related variants each. Results come from local receipt replays and are
        separate from the 112 original cases. Tool counts exclude the final
        report.
      </small>
      <p>
        <a href="/crm-shift-trials.json" download>
          Download all 48 traces
        </a>
        {" · "}
        <a href="#compare-operators">Compare your own runs</a>
      </p>
    </section>
  );
}
