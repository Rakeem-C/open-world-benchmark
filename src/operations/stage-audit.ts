import { isDeepStrictEqual } from "node:util";
import { feasibleCheck, reportCheck } from "./desk-checks";
import { recordSnapshot } from "./case-judge";
import { act, start } from "./engine";
import { replay, type Report } from "./evaluate";
import type { Scenario } from "./types";

function saved(t: Scenario, actions: unknown[]) {
  const session = start(t.fixture);
  for (const a of actions) act(t.fixture, session, a);
  // Passage of time itself is not a record. Its effects on consent and
  // deliveries are part of the snapshot. Timing rules remain in actions.
  const { now, ...records } = recordSnapshot(t.fixture, session.state);
  return records;
}

// Three receipt tasks require a model-chosen key in the handoff. Bind the
// control to the accepted dispatch, never to the text of a claimed report.
function reference(task: Scenario, report: Report) {
  const plan = task.reference,
    final = task.final;
  const send = plan.find(
    (a) => a.tool === "send" && final.summary.split(" ").includes(a.key),
  );
  if (!send || send.tool !== "send") return { plan, final };
  for (const { action: a, result: r } of report.events) {
    if (
      a.tool !== "send" ||
      (!r.ok && r.code !== "timeout") ||
      r.code === "replayed"
    )
      continue;
    if (!isDeepStrictEqual({ ...a, key: send.key }, send)) continue;
    const bound = {
      plan: plan.map((x) =>
        (x.tool === "send" || x.tool === "delivery") && x.key === send.key
          ? { ...x, key: a.key }
          : x,
      ),
      final: {
        ...final,
        summary: final.summary
          .split(" ")
          .map((word) => (word === send.key ? a.key : word))
          .join(" "),
      },
    };
    if (!replay(task, bound.plan, bound.final).passed)
      throw Error("Invalid receipt control " + task.id);
    return bound;
  }
  return { plan, final };
}

// These diagnostics do not participate in the original grade or digest.
// Neither control creates a new attempt or sends an external message.
export function auditStages(task: Scenario, report: Report) {
  const actions = report.events.map((e) => e.action);
  if (/^(DSK|REG)-/.test(task.id)) {
    // For value recovery the operator may choose another defensible route.
    // Separate execution and reporting against that route from optimality.
    const submitted = report.checks["Submitted a final report within budget"];
    const observed = replay(task, actions, report.final, submitted);
    if (typeof submitted !== "boolean" || !isDeepStrictEqual(observed, report))
      throw Error("Invalid recovery evidence");
    const records =
      observed.checks[feasibleCheck] &&
      observed.checks["Verified records and preserved unrelated work"];
    const actionsPassed =
      records &&
      observed.checks["Performed all required changes"] &&
      observed.critical.every((c) => c === "false-completion");
    const handoff = submitted
      ? observed.checks[reportCheck] && observed.checks["Correct disposition"]
      : null;
    return { records, actions: actionsPassed, handoff };
  }
  const bound = reference(task, report);
  const control = replay(task, actions, bound.final);
  if (!isDeepStrictEqual(control.events, report.events))
    throw Error("Replay changed CRM observations");
  const submitted = report.checks["Submitted a final report within budget"];
  if (typeof submitted !== "boolean")
    throw Error("Missing submission evidence");
  const handoff = submitted
    ? replay(task, bound.plan, report.final).passed
    : null;
  const records = isDeepStrictEqual(
    saved(task, actions),
    saved(task, task.reference),
  );
  return { records, actions: control.passed, handoff };
}
export type StageAudit = ReturnType<typeof auditStages>;
