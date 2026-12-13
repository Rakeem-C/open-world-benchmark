"use client";
import { useState, useRef } from "react";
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
      {s.repeatable !== null && (
        <small>
          {s.repeatable} of {s.cases} cases passed every attempt
        </small>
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
export function OperationsCompare({
  version,
  digest,
  starterDigest,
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
  version: string;
  digest: string;
  starterDigest?: string;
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
  const [slots, setSlots] = useState<Slot[]>([
    { name: "Model A" },
    { name: "Model B" },
  ]);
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
        throw Error("The scorecard must be smaller than 10 MB.");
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
      const suite = [
        restart,
        dispatch,
        { ...queue, digest: queueArchive },
        queue,
        meeting,
        portfolio,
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
    <section className="oc" aria-label="Compare local reports">
      <div className="ops-label">PRIVATE COMPARISON</div>
      <h2>Compare two CRM operators</h2>
      <p>
        Load one JSON scorecard per configuration. These files stay in your
        browser. Names and results are self-reported. Use the same suite, tools,
        time limits and attempt counts.{" "}
        <a href="#dispatch">Try the dispatch suite</a>.
      </p>
      <div className="oc-slots">
        {slots.map((slot, i) => (
          <div key={i}>
            <label>
              Model {i ? "B" : "A"}
              <input
                type="file"
                accept=".json,application/json"
                onChange={(e) => choose(i, e.target.files?.[0])}
              />
            </label>
            {slot.error && <p role="alert">{slot.error}</p>}
            {slot.card && (
              <>
                <small>
                  {slot.control && "Scripted control · "}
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
