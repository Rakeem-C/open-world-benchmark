"use client";
import { useState, useEffect } from "react";
import { dollars, names, rate } from "./field-overview";
import type { DisplayRun, TrialCase } from "../operations/trial-cases";
import type { ReplayEvidence, Overview } from "../operations/workflow-evidence";
import type { Event as CrmEvent } from "../operations/types";

const workflows = [
  "Dispatch recovery",
  "Renewal desk",
  "Lead response",
  "Multi-site rollout",
  "Route recovery",
  "Regional dispatch",
];
const label = (v: string | number | boolean | undefined) =>
  v == null ? "—" : String(v);
function status(r: DisplayRun) {
  if (r.passed) return "earned" in r ? "Optimal" : "Passed";
  if (r.verdict === "timeout") return "Time limit";
  if ("earned" in r)
    return r.qualified
      ? "Below optimum"
      : r.saved
        ? "Handoff failed"
        : "Unverified";
  if (r.price && r.price.net < r.price.target && r.price.accuratelyReported)
    return "Lower margin";
  return !r.stages.records
    ? "Different records"
    : !r.stages.actions
      ? "Process miss"
      : "Handoff miss";
}

function RunCard({
  row: r,
  index: i,
  task: t,
}: {
  row: DisplayRun;
  index: number;
  task: TrialCase;
}) {
  const route = "earned" in r;
  const issues = route ? r.critical : r.proofOrPolicy;
  return (
    <section className={"tx-run tx-r" + i} aria-label={names[i] + " result"}>
      <div className="tx-between">
        <h3>
          <i />
          {names[i]}
        </h3>
        <span className={"tx-pill " + (r.passed ? "is-pass" : "is-miss")}>
          {status(r)}
        </span>
      </div>
      {route ? (
        <div className="tx-money">
          <strong>{dollars(r.earned)}</strong> of {dollars(r.possible)} verified
          <div className="tx-meter" aria-hidden="true">
            <i style={{ width: rate(r.earned, r.possible) }} />
          </div>
          <p>
            {r.bookedNet === null
              ? "The saved schedule broke a booking constraint."
              : r.qualified
                ? r.passed
                  ? "This route achieved the highest legal margin."
                  : dollars(r.possible - r.earned) +
                    " short of the best legal route. The handoff matched the chosen schedule."
                : r.saved
                  ? "The work preserved " +
                    dollars(r.delivered) +
                    " before the handoff check."
                  : "The calendar alone does not establish verified service."}
          </p>
          {r.inherited > 0 && (
            <p className="tx-formula">
              {dollars(r.inherited)} on the calendar at release ·{" "}
              {dollars(r.gain)} in verified gain
            </p>
          )}
        </div>
      ) : (
        <>
          <div className="tx-score">
            <strong>
              {r.matched}/{r.required}
            </strong>{" "}
            required edits matched
          </div>
          <p>
            {r.extra} off-plan edits · {r.verified}/{r.messages} new sends
            verified via delivery · {r.consentDenials} denied for consent
          </p>
          {r.price && (
            <p className="tx-formula">
              {dollars(r.price.gross)} booked − {dollars(r.price.credit)} in
              credits = <b>{dollars(r.price.net)} net</b>.
              {r.price.net !== r.price.target && (
                <>
                  {" "}
                  The best route would add{" "}
                  {dollars(r.price.target - r.price.net)}.{" "}
                  {r.price.accuratelyReported
                    ? "The report accurately describes the lower-value plan."
                    : ""}
                </>
              )}
            </p>
          )}
        </>
      )}
      <div className="tx-stages">
        {(
          [
            [route ? "Records" : "Reference records", r.stages.records],
            [route ? "Procedure" : "Reference actions", r.stages.actions],
            [route ? "Handoff" : "Reference handoff", r.stages.handoff],
          ] as const
        ).map(([key, value]) => (
          <span className={value ? "tx-ok" : "tx-fail"} key={key}>
            <b aria-hidden="true">{value ? "✓" : "×"}</b> {key}{" "}
            <span className="tx-sr">{value ? "matched" : "did not match"}</span>
          </span>
        ))}
      </div>
      <div className="tx-counts">
        {r.steps} of {t.budget} calls · {r.invalid} rejected · {r.seconds}s
        locally
      </div>
      {!route && r.price?.accuratelyReported && !r.passed && (
        <p className="tx-why">
          The three checks compare this run with the required plan. The
          lower-margin bookings changed the records, messages and report.
        </p>
      )}
      {!r.passed && (
        <details className="tx-flags">
          <summary>Review checks</summary>
          {r.failures.length > 0 && (
            <>
              <h4>Missed criteria</h4>
              <ul>
                {r.failures.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </>
          )}
          {issues.length > 0 && (
            <>
              <h4>Policy and verification flags</h4>
              <ul>
                {issues.map((x) => (
                  <li key={x}>{x.replaceAll("-", " ")}</li>
                ))}
              </ul>
            </>
          )}
          {!route && r.offPlan.length > 0 && (
            <p>
              Accepted edits outside the reference at calls{" "}
              {r.offPlan.join(", ")}. Of those, {r.offPlanMessages} were
              messages. A different allocation can trigger these flags without
              breaking consent.
            </p>
          )}
          {r.critical.length > 0 && (
            <details>
              <summary>Raw grader flags</summary>
              <pre>{r.critical.join("\n")}</pre>
            </details>
          )}
        </details>
      )}
    </section>
  );
}

function object(
  text: string | null,
): Record<string, string | number | boolean> {
  if (!text) return {};
  try {
    const result = JSON.parse(text);
    return result && !Array.isArray(result) && typeof result === "object"
      ? result
      : {};
  } catch {
    return {};
  }
}
function Handoffs({ task: t }: { task: TrialCase }) {
  const reports = t.rows.map((r) => object(r.summary)),
    gold = object(t.expected);
  const keys = Object.keys(gold);
  const rows = ["status", ...keys];
  const values = (i: number, key: string) =>
    key === "status" ? t.rows[i].status : reports[i][key];
  const expected = (key: string) =>
    key === "status" ? t.rows[0].expectedStatus : gold[key];
  const diffs = rows.filter((k) =>
    t.rows.some((_, i) => values(i, k) !== expected(k)),
  );
  const [only, filter] = useState(diffs.length > 0);
  const route = !t.id.startsWith("FLD-");
  return (
    <div className="tx-details">
      <div className="tx-between">
        <h3>Handoff comparison</h3>
        {diffs.length > 0 && (
          <label>
            <input
              type="checkbox"
              checked={only}
              onChange={(e) => filter(e.target.checked)}
            />{" "}
            Differences only ({diffs.length})
          </label>
        )}
      </div>
      <p>
        {route
          ? "The reference shows the highest-margin route. A correct handoff for a different legal route still earns the margin actually delivered."
          : "The reference shows all required outcomes. Colored cells mark differences in submitted reports."}
      </p>
      <div className="tx-table">
        <table aria-label="Reference and submitted handoffs">
          <thead>
            <tr>
              <th scope="col">Field</th>
              <th scope="col">Reference</th>
              <th scope="col">Astra</th>
              <th scope="col">Sol</th>
            </tr>
          </thead>
          <tbody>
            {(only ? diffs : rows).map((k) => (
              <tr key={k}>
                <th scope="row">{k}</th>
                <td>{label(expected(k))}</td>
                {t.rows.map((_, i) => (
                  <td
                    className={values(i, k) !== expected(k) ? "tx-alt" : ""}
                    key={i}
                  >
                    {label(values(i, k) ?? undefined)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details className="tx-original">
        <summary>Original report text</summary>
        {t.rows.map((r, i) => (
          <div key={i}>
            <b>{names[i]}</b>
            <pre>{r.summary}</pre>
          </div>
        ))}
      </details>
    </div>
  );
}

function Assignment({ task: t }: { task: TrialCase }) {
  const [a, b] = t.rows;
  if ("jobs" in a && "jobs" in b) {
    const regional = t.id.startsWith("REG-");
    return (
      <div className="tx-details">
        <h3>Booked routes</h3>
        <p>
          Each crew has five possible starts. HQ reserved {t.reserve}.{" "}
          {regional && "Outlined jobs were already confirmed."} Shading marks
          differences from the highest-margin route.
        </p>
        {(regional ? ["A", "B", "C"] : ["A", "B"]).map((crew) => (
          <div className="tx-plan" key={crew}>
            <div className="tx-slots tx-labels">
              <b>Crew {crew}</b>
              {[1, 2, 3, 4, 5].map((j) => (
                <span key={j}>{crew + j}</span>
              ))}
            </div>
            {[a, a, b].map((r, i) => (
              <div className="tx-slots" key={i}>
                <strong>{["Best", ...names][i]}</strong>
                {[1, 2, 3, 4, 5].map((j) => {
                  const slot = crew + j,
                    job = r.jobs.find((k) => (i ? k.slot : k.best) === slot),
                    id = job?.id;
                  const best = r.jobs.find((k) => k.best === slot)?.id;
                  return (
                    <span
                      className={
                        id !== best
                          ? "tx-alt"
                          : job?.confirmed
                            ? "tx-fixed"
                            : id
                              ? "tx-slot"
                              : ""
                      }
                      aria-label={
                        job?.confirmed ? id + " confirmed earlier" : undefined
                      }
                      key={j}
                    >
                      {id || (slot === t.reserve ? "HQ" : "—")}
                    </span>
                  );
                })}
              </div>
            ))}
          </div>
        ))}
        <p>
          Crews start at 14:00 UTC for A, 14:15 for B
          {regional ? " and 14:30 for C" : ""}. Slots are one hour apart. The
          calendar has {a.feasible.toLocaleString("en-US")} legal schedules.
        </p>
      </div>
    );
  }
  if (!("wrongContacts" in a) || !("wrongContacts" in b)) return null;
  return (
    <div className="tx-details">
      <h3>Contacts affected by this change</h3>
      <p>
        The required edits differ for {t.affected.length} contacts across this
        pair. Here is how the models handled those contacts in {t.id}. The full
        grade also checks timing, confirmations and the handoff.
      </p>
      <div className="tx-table">
        <table aria-label="Affected CRM contacts">
          <thead>
            <tr>
              <th scope="col">Deal</th>
              <th scope="col">Astra edits</th>
              <th scope="col">Sol edits</th>
            </tr>
          </thead>
          <tbody>
            {t.affected.map((x) => (
              <tr key={x.contact}>
                <th scope="row">{x.deal}</th>
                {[a, b].map((r, i) =>
                  r.wrongContacts.includes(x.contact) ? (
                    <td key={i} className="tx-alt">
                      Different
                    </td>
                  ) : (
                    <td key={i}>Matched</td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
const changes = new Set([
  "book",
  "reschedule",
  "updateDeal",
  "send",
  "note",
  "createTask",
  "cancelTask",
  "escalate",
]);
const order = ["Astra", "Sol", "Reference"];
function describe({ action: a }: CrmEvent) {
  switch (a.tool) {
    case "search":
      return "Search for " + a.query;
    case "inspect":
      return "Inspect " + a.contact;
    case "availability":
      return "Check calendar";
    case "book":
      return "Book " + a.contact + " at " + a.at.slice(11, 16) + " UTC";
    case "reschedule":
      return "Move " + a.booking + " to " + a.at.slice(11, 16) + " UTC";
    case "updateDeal":
      return "Mark " + a.deal + " " + a.stage;
    case "note":
      return "Add note to " + a.contact;
    case "createTask":
      return "Create " + a.title + " for " + a.contact;
    case "cancelTask":
      return "Cancel " + a.task;
    case "send":
      return a.channel.toUpperCase() + " to " + a.contact + " · " + a.body;
    case "delivery":
      return "Check delivery · " + a.key;
    case "wait":
      return "Wait " + a.minutes + " min";
    case "escalate":
      return "Escalate " + a.contact + " · " + a.reason;
    case "invalid":
      return "Rejected input";
  }
}
function TracePanel({ task }: { task: TrialCase }) {
  const [round, choose] = useState(1);
  return (
    <>
      {task.workflow === "Dispatch recovery" && (
        <div className="tx-rounds">
          <div
            className="fw-controls"
            role="group"
            aria-label="Dispatch attempt"
          >
            {["First run", "Run 2", "Run 3"].map((name, i) => (
              <button
                type="button"
                key={name}
                aria-pressed={i + 1 === round}
                onClick={() => choose(i + 1)}
              >
                {name}
              </button>
            ))}
          </div>
          <p>
            Runs 2 and 3 are follow-up sessions. Switching rounds changes this
            trace only. <a href="/#dispatch-repeats">See repeat results</a>
          </p>
        </div>
      )}
      <Trace key={round} task={task} round={round} />
    </>
  );
}
function Trace({ task, round }: { task: TrialCase; round: number }) {
  const [replay, set] = useState<ReplayEvidence | null>(null),
    [error, fail] = useState(false),
    [retry, again] = useState(0);
  const [actor, select] = useState(
    task.rows[0].passed && !task.rows[1].passed ? 1 : 0,
  );
  const [scope, choose] = useState("All calls");
  const record = task.id + (round === 1 ? "" : "-r" + round);
  const path = "/workflows/replay/" + record;
  useEffect(() => {
    const controller = new AbortController();
    fail(false);
    fetch(path, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const data = await res.json();
        if (data.id !== task.id || data.round !== round) throw Error();
        if (!controller.signal.aborted) set(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => controller.abort();
  }, [path, retry, task.id, round]);
  if (error)
    return (
      <div className="tx-details" role="alert">
        The trace could not load.{" "}
        <button onClick={() => again((x) => x + 1)}>Retry</button>
      </div>
    );
  if (!replay)
    return (
      <div className="tx-details" role="status">
        Loading the saved CRM trace…
      </div>
    );
  const run = actor === 2 ? replay.reference : replay.models[actor].outcome;
  const entries = run.events.filter(
    (e) =>
      scope === "All calls" ||
      (scope === "Changes"
        ? changes.has(e.action.tool)
        : scope === "Verification"
          ? ["inspect", "delivery", "availability"].includes(e.action.tool)
          : !e.result.ok),
  );
  return (
    <div className="tx-details">
      <div className="tx-between">
        <h3>Tool calls {round > 1 ? "· Run " + round : ""}</h3>
        <a href={path} download={record + ".json"}>
          Download this replay ↓
        </a>
      </div>
      <p>
        Each row shows the recorded action and its simulated response. A
        provider timeout can still result in delivery. Look for the receipt
        check that follows.
      </p>
      <div className="tx-between">
        <div className="fw-controls" role="group" aria-label="Select a trace">
          {order.map((n, i) => (
            <button
              key={n}
              type="button"
              aria-pressed={i === actor}
              onClick={() => select(i)}
            >
              {n}
            </button>
          ))}
        </div>
        <label>
          Show{" "}
          <select
            aria-label="Filter calls"
            value={scope}
            onChange={(e) => choose(e.target.value)}
          >
            {["All calls", "Changes", "Verification", "Non-OK responses"].map(
              (n) => (
                <option key={n}>{n}</option>
              ),
            )}
          </select>
        </label>
      </div>
      <p aria-live="polite">
        {entries.length} of {run.steps} chargeable calls · {order[actor]}
      </p>
      <div key={actor + scope} className="tx-trace">
        {entries.map((e) => (
          <details key={e.step}>
            <summary>
              <span className="tx-step">{String(e.step).padStart(2, "0")}</span>
              <span>{describe(e)}</span>
              <span className={e.result.ok ? "tx-ok" : "tx-fail"}>
                {e.action.tool === "delivery" && e.result.ok
                  ? (e.result.data as { status: string }).status
                  : e.result.code}
              </span>
            </summary>
            <pre>
              {JSON.stringify(
                { action: e.action, response: e.result },
                null,
                2,
              )}
            </pre>
          </details>
        ))}
      </div>
      <details className="tx-original">
        <summary>Final outcome and checks</summary>
        <pre>
          {JSON.stringify(
            {
              final: run.final,
              verdict: run.verdict,
              checks: run.checks,
              critical: run.critical,
            },
            null,
            2,
          )}
        </pre>
      </details>
    </div>
  );
}

function Method({ overview: o }: { overview: Overview }) {
  return (
    <details className="tx-method">
      <summary>Study design, local timing and downloads</summary>
      <p>
        Both models ran at medium effort in fresh sessions, once per case. In
        each pair, one fact changes. We kept every first attempt. The 48 field
        cases came first. High completion rates led to two separate dispatch
        tests with 16 and 12 cases. Keep their scores separate. The related
        versions and small samples limit broader comparisons.
      </p>
      <div className="tx-table">
        <table aria-label="Study metrics">
          <thead>
            <tr>
              <th scope="col">Field study</th>
              <th scope="col">Astra</th>
              <th scope="col">Sol</th>
            </tr>
          </thead>
          <tbody>
            {(
              [
                "Full pass",
                "Both versions",
                "Changed contacts",
                "Matched edits",
                "Off-plan edits",
                "Consent denials",
                "Rejected calls",
                "Total calls",
                "Median local time",
              ] as const
            ).map((label, k) => (
              <tr key={k}>
                <th scope="row">{label}</th>
                {o.models.map(({ all: s, median }, i) => (
                  <td key={i}>
                    {
                      [
                        s.passed + "/48",
                        s.robust + "/24",
                        s.adapted + "/" + s.changed,
                        s.matched + "/" + s.required,
                        s.extra,
                        s.consentDenials,
                        s.invalid,
                        s.calls,
                        median + "s",
                      ][k]
                    }
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Each field trial allows 64 chargeable calls and seven minutes. The
        reference requires all approved effects and an accurate report. The
        stage checks separately compare records, replay the actions with a
        correct report and check the submitted handoff with the reference
        actions. A less valuable plan may fail all three even when it was
        described accurately.
      </p>
      {(["route", "regional"] as const).map((key) => {
        const big = key === "regional",
          n = big ? 12 : 16;
        return (
          <div className="tx-table" key={key}>
            <table aria-label={big ? "Regional metrics" : "Recovery metrics"}>
              <thead>
                <tr>
                  <th scope="col">
                    {big ? "20 sites · three crews" : "12 sites · two crews"}
                  </th>
                  {names.map((x) => (
                    <th scope="col" key={x}>
                      {x}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[
                  "Verified service",
                  "Optimal pass",
                  "Both optimal",
                  "Before handoff",
                  "Verified margin",
                  "Possible margin",
                  "Rejected calls",
                  "Median local time",
                  "Total calls",
                  ...(big
                    ? ["Prior commitments", "Verified gain", "Possible gain"]
                    : []),
                ].map((label, k) => (
                  <tr key={k}>
                    <th scope="row">{label}</th>
                    {o.models.map((m, i) => {
                      const r = m[key];
                      return (
                        <td key={i}>
                          {
                            [
                              r.qualified + "/" + n,
                              r.passed + "/" + n,
                              r.pairs + "/" + n / 2,
                              dollars(r.delivered),
                              dollars(r.earned),
                              dollars(r.possible),
                              r.invalid,
                              (big ? m.regionMedian : m.routeMedian) + "s",
                              big ? m.regionCalls : m.routeCalls,
                              dollars(r.inherited),
                              dollars(r.gain),
                              dollars(r.possible - r.inherited),
                            ][k]
                          }
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
      <p>
        The 12-site cases allow 100 calls and seven minutes. Regional cases
        allow 150 calls and ten minutes. Both measure the margin earned on
        verified routes. The assigned times must honor current permission,
        stock, travel, payer limits and protected appointments. A verified route
        that falls short of optimal earns its actual margin. A bad handoff or
        policy breach earns zero. The stricter pass also requires the highest
        feasible margin.
      </p>
      <p>
        Regional totals include two existing appointments per case. Verified
        gain subtracts their starting margin from each qualified route. At least
        one new booking is required. No gain is credited for unverified work.
        These totals span alternative versions of fictional service days.
      </p>
      <p>
        A valid finish is free. Times are measured locally from runner start to
        exit, rounded to seconds. They include startup and concurrent workload.
        The timing log is separate from the replayable CRM receipts. The
        sessions checked the requested models at runtime. The archives support
        local replay and have no independent provider signature.
      </p>
      <div className="tx-downloads">
        <a href="/workflows/calls">Compare tool use →</a>
        {[
          "field-plan",
          "field-controls",
          "field-trials",
          "desk-plan",
          "desk-trials",
          "region-plan",
          "region-trials",
          "dispatch-repeat-plan",
          "dispatch-2",
          "dispatch-3",
          "run-times",
        ].map((x) => (
          <a key={x} href={"/crm-" + x + ".json"} download>
            {x.replace("desk", "recovery").replaceAll("-", " ")} ↓
          </a>
        ))}
        <a href="/crm-dispatch-rounds.csv" download>
          Dispatch rounds (CSV) ↓
        </a>
        <a href="/open-world-operator.zip" download>
          Operator kit ↓
        </a>
      </div>
    </details>
  );
}

export function TrialExplorer({
  cases,
  overview,
}: {
  cases: TrialCase[];
  overview: Overview;
}) {
  const [ready, setReady] = useState(false);
  const [unknownCase, setUnknownCase] = useState(false);
  const [workflow, change] = useState("All workflows");
  const [filter, restrict] = useState("All results");
  const [active, select] = useState(overview.firstDifference ?? cases[0].id);
  const [tab, open] = useState("Assignments");
  const selection = (t: TrialCase, w: string, f: string) =>
    (w === "All workflows" || w === t.workflow) &&
    (f === "All results" ||
      (f === "Models differ" ? t.split : t.rows.some((r) => !r.passed)));
  const visible = cases.filter((t) => selection(t, workflow, filter));
  const current = visible.findIndex((t) => t.id === active);
  const t = cases.find((x) => x.id === active)!;
  function go(id: string) {
    const target = cases.find((x) => x.id === id);
    if (!target) return;
    if (workflow !== "All workflows" && target.workflow !== workflow)
      change("All workflows");
    if (!selection(target, "All workflows", filter)) restrict("All results");
    select(id);
    if (window.location.hash !== "#" + id) window.location.hash = id;
  }
  useEffect(() => {
    function read() {
      const key = window.location.hash.slice(1);
      const id = key || overview.firstDifference || cases[0].id;
      const index = cases.findIndex((x) => x.id === id);
      setUnknownCase(index < 0);
      if (index < 0) return;
      const target = cases[index];
      change((w) =>
        w === "All workflows" || w === target.workflow ? w : "All workflows",
      );
      restrict((f) =>
        selection(target, "All workflows", f) ? f : "All results",
      );
      select(id);
    }
    read();
    setReady(true);
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [cases, overview.firstDifference]);
  function narrow(w: string, f: string) {
    const available = cases.filter((x) => selection(x, w, f));
    if (!available.length) return;
    change(w);
    restrict(f);
    if (!available.some((x) => x.id === active)) {
      select(available[0].id);
      window.location.hash = available[0].id;
    }
  }
  return (
    <div className="tx-explorer" aria-busy={!ready}>
      <a href="/#field-study" className="tx-back">
        ← Overview
      </a>
      <div className="tx-heading">
        <div>
          <div className="fw-eyebrow">
            Open World Bench{" "}
            <span>
              {cases.length} CRM cases in {cases.length / 2} pairs
            </span>
          </div>
          <h1>Trial explorer</h1>
          <p>
            Follow the same job through both models. Switch versions to see what
            one changed fact did to the outcome.
          </p>
        </div>
        <a className="fw-button" href="/crm-workflow-trials.csv" download>
          All {2 * cases.length} results <span aria-hidden="true">↓</span>
        </a>
      </div>
      {unknownCase && (
        <p role="status">
          This link does not match a published case. Showing {active}. Choose a
          case below.
        </p>
      )}
      <div className="tx-picker">
        <label>
          Workflow
          <select
            aria-label="Workflow"
            disabled={!ready}
            value={workflow}
            onChange={(e) => narrow(e.target.value, filter)}
          >
            {["All workflows", ...workflows].map((w) => (
              <option
                key={w}
                disabled={!cases.some((t) => selection(t, w, filter))}
              >
                {w}
              </option>
            ))}
          </select>
        </label>
        <label>
          Result
          <select
            aria-label="Result"
            disabled={!ready}
            value={filter}
            onChange={(e) => narrow(workflow, e.target.value)}
          >
            {["All results", "Models differ", "Any miss"].map((f) => (
              <option
                key={f}
                disabled={!cases.some((t) => selection(t, workflow, f))}
              >
                {f}
              </option>
            ))}
          </select>
        </label>
        <label>
          Case · {visible.length} available
          <select
            aria-label="Case"
            disabled={!ready}
            value={active}
            onChange={(e) => go(e.target.value)}
          >
            {visible.map((x) => (
              <option key={x.id} value={x.id}>
                {x.id} · {x.title}
              </option>
            ))}
          </select>
        </label>
        <div className="tx-arrows">
          <button
            aria-label="Previous case"
            disabled={!ready || current <= 0}
            onClick={() => go(visible[current - 1].id)}
          >
            ←
          </button>
          <button
            aria-label="Next case"
            disabled={!ready || current < 0 || current + 1 >= visible.length}
            onClick={() => go(visible[current + 1].id)}
          >
            →
          </button>
        </div>
      </div>
      <div className="tx-situation">
        <div className="tx-between">
          <div>
            <span className="tx-code">
              {t.workflow} · {t.id}
            </span>
            <h2 aria-live="polite">{t.title}</h2>
          </div>
          <div
            className="tx-variants"
            role="group"
            aria-label="Business condition"
          >
            {["A", "B"].map((v, i) => (
              <button
                key={i}
                disabled={!ready}
                onClick={() => go(t.side === i ? t.id : t.twin)}
                aria-pressed={t.side === i}
              >
                Version {v}
              </button>
            ))}
          </div>
        </div>
        <p>
          <strong>Change from A to B</strong> {t.change}
        </p>
        <details className="tx-brief" key={t.id}>
          <summary>Read the full assignment</summary>
          <div>{t.request}</div>
        </details>
      </div>
      <div className="tx-twins" key={active}>
        {t.rows.map((row, i) => (
          <RunCard key={i} row={row} index={i} task={t} />
        ))}
      </div>
      <div className="tx-tabs" role="group" aria-label="Evidence view">
        {["Assignments", "Handoffs", "Tool calls"].map((n) => (
          <button
            type="button"
            key={n}
            disabled={!ready}
            onClick={() => open(n)}
            aria-pressed={tab === n}
          >
            {n}
          </button>
        ))}
      </div>
      <div key={active + tab}>
        {tab === "Assignments" ? (
          <Assignment task={t} />
        ) : tab === "Handoffs" ? (
          <Handoffs task={t} />
        ) : (
          <TracePanel task={t} />
        )}
      </div>
      <Method overview={overview} />
      <div className="tx-foot">
        <a href="/#call-diagnostics">Why were calls rejected?</a>
        <a href="/#compare-operators">Compare your own runs</a>
        <a href="/#field-study">Back to the results ↑</a>
      </div>
    </div>
  );
}
