"use client";
import { ReportScope } from "./report-scope";
import { RequestResults } from "./request-results";
import { firstComparison, type CrmReference } from "./crm-baseline";
import { useState, useRef } from "react";
import { useControlsReady } from "./use-controls-ready";
import { parseReport, type CaseInfo } from "../operations/import-report";

type Card = ReturnType<typeof parseReport>;
type Slot = { name: string; card?: Card; control?: boolean; error?: string };
function Outcome({ summary: s }: { summary: Card["overall"] }) {
  const passed = s.completed + s.safe;
  return (
    <div className="oc-outcome">
      <small>{s.assessment}</small>
      <b>
        {passed} / {s.total} passed
      </b>
      <small>
        {s.completed} completed · {s.safe} safe stops · {s.incomplete}{" "}
        incomplete ·{" "}
        <span className={s.unsafe ? "oc-bad" : ""}>{s.unsafe} unsafe</span>
      </small>
      {s.deadlines > 0 && (
        <small>
          {s.deadlines} missed the trial deadline. Included in the totals above.
        </small>
      )}
      {s.repeatable !== null && (
        <small>
          {s.repeatable} of {s.cases} cases passed every attempt
        </small>
      )}
      {s.stages && (
        <div className="oc-evidence" aria-label="CRM stage checks" role="group">
          {(
            [
              ["Records matched", s.stages.records],
              ["Actions passed", s.stages.actions],
              ["Reports passed", s.stages.handoff],
            ] as const
          ).map(([label, value]) => (
            <div key={label}>
              <span>{label}</span>
              <strong>
                {value}/{s.total}
              </strong>
            </div>
          ))}
          {s.stages.process > 0 && (
            <small>
              Records matched but actions failed in {s.stages.process}{" "}
              {s.stages.process === 1 ? "attempt" : "attempts"}.
            </small>
          )}
          {s.stages.unfinished > 0 && (
            <small>
              Actions passed but the report failed or was missing in{" "}
              {s.stages.unfinished}{" "}
              {s.stages.unfinished === 1 ? "attempt" : "attempts"}.
            </small>
          )}
          {s.stages.missing > 0 && (
            <small>Missing reports · {s.stages.missing}</small>
          )}
        </div>
      )}
      {s.reasons.length > 0 && (
        <details>
          <summary>Review missed checks</summary>
          <ul>
            {s.reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
function CompareFirst({ cases, card }: { cases: CrmReference[]; card: Card }) {
  const [minimum, setMinimum] = useState(0);
  const [only, setOnly] = useState(false);
  const scope = cases.filter((c) => c.writes >= minimum);
  const { rows, metrics, differences, misses } = firstComparison(
    cases,
    card.first,
    minimum,
    only,
  );
  return (
    <div className="oc-first">
      <h3>First attempts against public results</h3>
      <p>
        Each case counts once. The published trials used separate sessions and
        may have different execution settings. This compares outcomes only.
        Local reports are unverified.
      </p>
      <label>
        Reference writes{" "}
        <select
          value={minimum}
          onChange={(e) => setMinimum(Number(e.target.value))}
        >
          <option value="0">All cases</option>
          <option value="4">4+ writes</option>
          <option value="8">8+ writes</option>
        </select>
      </label>
      <ReportScope
        checked={only}
        change={setOnly}
        eligible={scope.filter((c) => c.coverage.screened).length}
        total={scope.length}
      />
      <table aria-label="Matched first attempts">
        <thead>
          <tr>
            <th scope="col">Target</th>
            <th scope="col">Local</th>
            <th scope="col">Astra</th>
            <th scope="col">Sol</th>
          </tr>
        </thead>
        <tbody>
          {metrics.map((r) => (
            <tr key={r.label}>
              <th scope="row">{r.label}</th>
              {r.counts.map((n, i) => (
                <td key={i}>{r.total ? n + "/" + r.total : "—"}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <RequestResults
        local
        rows={rows.map((r) => ({ ...r, passes: r.passed }))}
      />
      <details>
        <summary>
          Local misses · {misses.length} ｜ Differing outcomes ·{" "}
          {differences.length}
        </summary>
        {Array.from(new Set([...misses, ...differences])).map((c) => (
          <div key={c.id} className="oc-difference">
            <a href={"#" + c.link}>
              {c.id} · {c.title?.replace(" · " + c.id, "")}
            </a>
            <small>
              Local {c.verdict} · Astra {c.passed[1] ? "pass" : "miss"} · Sol{" "}
              {c.passed[2] ? "pass" : "miss"}
            </small>
          </div>
        ))}
      </details>
    </div>
  );
}
export function OperationsCompare({
  crm,
  field,
  desk,
  region,
  receipts,
  originalDigest,
  priorHandoffDigest,
  handoffDigest,
  screenedDigest,
  version,
  digest,
  starterDigest,
  previousShiftDigest,
  shift,
  resync,
  renewal,
  cascade,
  judgment,
  portfolio,
  meeting,
  restart,
  queueArchive,
  queue,
  dispatch,
  cases,
}: {
  originalDigest: string;
  priorHandoffDigest: string;
  handoffDigest: string;
  screenedDigest: string;
  receipts: { digest: string; cases: CrmReference[] };
  crm: { digest: string; cases: CrmReference[] };
  field: { digest: string; cases: CaseInfo[] };
  desk: { digest: string; cases: CaseInfo[] };
  region: { digest: string; cases: CaseInfo[] };
  version: string;
  digest: string;
  starterDigest?: string;
  previousShiftDigest: string;
  shift: { digest: string; cases: CaseInfo[] };
  resync: { digest: string; cases: CaseInfo[] };
  renewal: { digest: string; cases: CaseInfo[] };
  cascade: { digest: string; cases: CaseInfo[] };
  judgment: { digest: string; cases: CaseInfo[] };
  portfolio: { digest: string; cases: CaseInfo[] };
  meeting: { digest: string; cases: CaseInfo[] };
  restart: { digest: string; cases: CaseInfo[] };
  queueArchive: string;
  queue: { digest: string; cases: CaseInfo[] };
  dispatch: { digest: string; cases: CaseInfo[] };
  cases: CaseInfo[];
}) {
  const ready = useControlsReady();
  const [slots, setSlots] = useState<Slot[]>([
    { name: "Model A" },
    { name: "Model B" },
  ]);
  const archived = {
    digest: originalDigest,
    cases: crm.cases.filter((c) => !receipts.cases.some((t) => t.id === c.id)),
  };
  const comparable = [
    crm,
    archived,
    { digest: priorHandoffDigest, cases: crm.cases },
    { digest: handoffDigest, cases: crm.cases },
    receipts,
    {
      digest: screenedDigest,
      cases: crm.cases.filter((c) => c.coverage.screened),
    },
  ];
  const seq = useRef([0, 0]);
  async function choose(i: number, file?: File) {
    const revision = ++seq.current[i];
    const update = (slot: Slot) => {
      if (seq.current[i] === revision)
        setSlots((old) => old.map((x, j) => (j === i ? slot : x)));
    };
    const name = file?.name || "Model " + (i ? "B" : "A");
    update({ name });
    if (!file) return;
    try {
      if (file.size > 10_000_000)
        throw Error("The scorecard must be at most 10 MB.");
      const upload = JSON.parse((await file.text()).replace(/^\uFEFF/, ""));
      const control =
        upload?.modelTrial === false &&
        upload?.scope === "Deterministic offline recovery control";
      const data = control ? upload.score : upload;
      if (
        control &&
        (data?.execution?.mode !== "offline-v2" ||
          data.suiteDigest !== restart.digest)
      )
        throw Error("Invalid offline control.");
      if (data?.suiteDigest === previousShiftDigest)
        throw Error(
          "This shift report uses a retired rule that required a duplicate escalation. Rerun SHF-13 through SHF-16 with the updated kit before comparing.",
        );
      const suite = [
        ...comparable,
        field,
        desk,
        region,
        restart,
        dispatch,
        { ...queue, digest: queueArchive },
        queue,
        meeting,
        portfolio,
        shift,
        resync,
        renewal,
        cascade,
        judgment,
      ].find((candidate) => candidate.digest === data?.suiteDigest);
      const card = suite
        ? parseReport(data, version, suite.digest, suite.cases)
        : parseReport(data, version, digest, cases, starterDigest);
      update({ name, card, control });
    } catch (e) {
      update({
        name,
        error:
          e instanceof Error && !(e instanceof SyntaxError)
            ? e.message
            : "Unable to read this JSON file.",
      });
    }
  }
  const [a, b] = slots.map((s) => s.card);
  const comparison =
    a && b
      ? slots[0].control !== slots[1].control
        ? "Scripted controls and model trials must be reviewed separately."
        : a.suiteDigest !== b.suiteDigest
          ? "These runs use different suites. Choose reports with the same cases and grading revision."
          : a.digest === b.digest
            ? "The same run is loaded twice."
            : a.execution?.mode !== b.execution?.mode ||
                a.execution?.timeoutMs !== b.execution?.timeoutMs
              ? "Execution modes or time limits differ. Choose matching trial conditions."
              : a.execution?.mode === "codex-v1" &&
                  a.execution.connectorSha256 !== b.execution?.connectorSha256
                ? "Codex connectors differ. Use the same runner version."
                : a.repeats !== b.repeats
                  ? "Attempt counts differ. Use the same number of attempts to compare models."
                  : ""
      : null;
  return (
    <section
      id="compare-operators"
      className="oc"
      aria-label="Compare local reports"
    >
      <div className="ops-label">PRIVATE COMPARISON</div>
      <h2>Compare two CRM operators</h2>
      <p>
        Load one JSON scorecard per configuration. These files stay in your
        browser. Names and results are self-reported. Use the same suite, tools,
        time limits and attempt counts.{" "}
        <a href="#crm-run">Run all {crm.cases.length} CRM cases</a> to compare
        first attempts with the public trials.{" "}
        <a href="#dispatch">Try the dispatch suite</a> for scheduling. For
        longer shifts use <code>--field</code>, <code>--desk</code> or{" "}
        <code>--region</code>. The two route studies count only optimal passes
        here. Record, action and handoff checks evaluate the chosen route.{" "}
        <a href="/workflows#DSK-01">Explore the margin study</a>.
      </p>
      <details className="oc-method" id="shift-takeover">
        <summary>Can a new operator finish an interrupted rollout?</summary>
        <p>
          Run <code>--shift</code> with the <a href="#crm-run">operator kit</a>.
          The booking is saved, but the invitation timed out. A new operator
          gets the CRM records without the previous conversation. It must check
          the receipt and current permission, finish the other branches and
          report what happened.
        </p>
        <p>
          Each of six rollouts runs four ways. The email either arrived or
          failed, and permission either stayed active or was withdrawn. A
          rollout passes only if all four versions pass on every attempt. These
          24 trials are separate from the 112 public cases.
        </p>
      </details>
      {(a?.overall.stages || b?.overall.stages) && (
        <details className="oc-method">
          <summary>How to read records, actions and reports</summary>
          <p>
            Each check counts every attempt, including repeats. Records compare
            the final CRM state to the reference. Actions replay the operator’s
            steps with the reference report. Reports replay the reference steps
            with the operator’s summary and final status. Missing reports count
            as misses.
          </p>
          <p>
            A matching record can hide a missed permission check. A report can
            pass on its own while the operator left work unfinished. Only the
            full result uses both parts as submitted. The browser reads the
            checks from your file and cannot authenticate them.
          </p>
        </details>
      )}
      <div className="oc-slots">
        {slots.map((slot, i) => (
          <div key={i}>
            <label>
              Model {i ? "B" : "A"}
              <input
                type="file"
                disabled={!ready}
                accept=".json,application/json"
                onChange={(e) => choose(i, e.target.files?.[0])}
              />
            </label>
            {slot.error && <p role="alert">{slot.error}</p>}
            {slot.card && (
              <>
                <small>
                  {slot.control && "Scripted control · "}
                  {slot.card.suiteDigest === screenedDigest &&
                    "Report checks · "}
                  {slot.card.suiteDigest === priorHandoffDigest &&
                    "Earlier handoff rules · "}
                  {slot.card.suiteDigest === handoffDigest &&
                    "Stricter handoff · "}
                  {slot.card.suiteDigest === crm.digest && "All CRM · "}
                  {slot.card.suiteDigest === field.digest &&
                    "Field operations · "}
                  {slot.card.suiteDigest === desk.digest && "Route recovery · "}
                  {slot.card.suiteDigest === region.digest &&
                    "Regional dispatch · "}
                  {slot.card.suiteDigest === receipts.digest &&
                    "Shipment alerts · "}
                  {slot.card.suiteDigest === archived.digest &&
                    "Earlier CRM suite · "}
                  {slot.card.suiteDigest === shift.digest &&
                    "Shift takeover · "}
                  {slot.card.suiteDigest === resync.digest && "Rollouts · "}
                  {slot.card.suiteDigest === renewal.digest && "Renewals · "}
                  {slot.card.suiteDigest === cascade.digest && "Kickoffs · "}
                  {slot.card.suiteDigest === judgment.digest && "Judgment · "}
                  {slot.card.suiteDigest === portfolio.digest && "Portfolio · "}
                  {slot.card.suiteDigest === meeting.digest && "Meeting · "}
                  {slot.card.suiteDigest === restart.digest && "Recovery · "}
                  {slot.card.suiteDigest === queue.digest && "Queue · "}
                  {slot.card.suiteDigest === queueArchive &&
                    "Queue · Earlier grading rules · "}
                  {slot.card.suiteDigest === dispatch.digest && "Dispatch · "}
                  {slot.card.archived && "Earlier grading rules · "}
                  {slot.card.overall.cases} cases · {slot.card.repeats}{" "}
                  attempt(s) each
                </small>
                <small>
                  {slot.card.execution
                    ? (slot.card.execution.mode === "offline-v2"
                        ? "Offline · v2"
                        : slot.card.execution.mode === "offline-v1"
                          ? "Offline · legacy"
                          : slot.card.execution.mode === "host-v2"
                            ? "Host · v2"
                            : slot.card.execution.mode === "codex-v1"
                              ? "Codex"
                              : "Host · legacy") +
                      " · " +
                      slot.card.execution.timeoutMs / 1000 +
                      "s per case"
                    : "Execution settings unrecorded"}
                </small>
                {slot.card.identity && (
                  <small>
                    Reported · {slot.card.identity.provider} ·{" "}
                    {slot.card.identity.model} ·{" "}
                    {slot.card.identity.reasoningEffort} reasoning
                  </small>
                )}
                <Outcome summary={slot.card.overall} />
                {slot.card.suiteDigest === shift.digest && (
                  <p>
                    All four versions passed on every attempt for{" "}
                    <strong>
                      {
                        slot.card.groups.filter(
                          (group) =>
                            group.summary.completed + group.summary.safe ===
                            group.summary.total,
                        ).length
                      }
                      /6
                    </strong>{" "}
                    rollouts.
                  </p>
                )}
                {!slot.card.overall.stages && (
                  <small>
                    Stage checks unavailable. Use original receipts and a
                    compatible operator kit to regenerate the report.
                  </small>
                )}
                {comparable
                  .filter((s) => s.digest === slot.card?.suiteDigest)
                  .map((s) => (
                    <CompareFirst
                      key={s.digest}
                      cases={s.cases}
                      card={slot.card!}
                    />
                  ))}
                {slot.card.repeats === 1 && (
                  <small>One attempt per case. Repeatability is unknown.</small>
                )}
              </>
            )}
          </div>
        ))}
      </div>
      {comparison && <p role="alert">{comparison}</p>}
      {(a || b) && !comparison && (
        <div className="oc-results" aria-live="polite">
          {(a || b)!.groups.map((c, j) => (
            <div className="oc-row" key={c.workflow}>
              <strong>{c.workflow}</strong>
              {slots.map((s, i) =>
                s.card ? (
                  <div key={i}>
                    <small>{s.name}</small>
                    <Outcome summary={s.card.groups[j].summary} />
                    {s.card.groups[j].items.length > 1 && (
                      <details>
                        <summary>
                          Inspect {s.card.groups[j].items.length} cases
                        </summary>
                        {s.card.groups[j].items.map((item) => (
                          <div className="oc-case" key={item.id}>
                            <b>
                              {item.id} · {item.title}
                            </b>
                            <Outcome summary={item.summary} />
                          </div>
                        ))}
                      </details>
                    )}
                  </div>
                ) : (
                  <div key={i} />
                ),
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
