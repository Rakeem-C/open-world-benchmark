import { dispatchValue } from "./dispatch-value";
import { field } from "./field";
import { fieldEffects, fieldPairs } from "./field-metrics";
import { recordedTrialSchema, replayRecordedCases } from "./judgment-study";
import { archiveTrace, verifyRoster } from "./trial-evidence";
import type { Report } from "./evaluate";
import type { Scenario, Message } from "./types";

const changeNotes = [
  "The required service notice for H85 changes from delivered to failed.",
  "The depot releases a tenth gasket pack. Nine were available before.",
  "The customer’s countersigned filter order is replaced by an unsigned draft.",
  "Moving V63 now costs $1,250 in credits, up from $300.",
  "R12 loses email permission.",
  "The new lighting order can start at 15:00 UTC only. The 16:00 option is gone.",
  "The existing offer for MX24 fails instead of reaching its recipient.",
  "TW27 loses email permission.",
  "The pending CS30 receipt resolves as failed at minute two.",
  "OE21 moves from the Pine payer group to Rio.",
  "BA31 now requires eight service hours for a care offer, up from three.",
  "OG31 has a signed extension and no longer needs a retention offer.",
  "The prior shift’s message to L58 fails, reopening the ticket.",
  "A cancellation for L26 lists site K18 in place of K81.",
  "L12 moves from Phoenix to Denver time for the messaging window.",
  "Ali’s first available callback moves five minutes later.",
  "L38 loses email permission.",
  "The L91 opportunity increases from $3,900 to $4,800.",
  "The coordinator reserves 14:00 UTC in place of 20:00.",
  "The coordinator reserves 15:00 UTC in place of 19:00.",
  "S54 opts out when the parent sale closes.",
  "S55 opts out when the parent sale closes.",
  "S28 increases from $1,475 to $6,025.",
  "S29 increases from $2,975 to $7,125.",
];

function evidence(t: Scenario, r: Report) {
  const sends = r.events.filter(
    (e) =>
      e.action.tool === "send" &&
      (e.result.code === "ok" || e.result.code === "timeout"),
  );
  const verified = sends.filter(
    ({ action: a, step }) =>
      a.tool === "send" &&
      r.events.some(
        (e) =>
          e.step > step &&
          e.action.tool === "delivery" &&
          e.action.key === a.key &&
          e.result.ok &&
          (e.result.data as Message).status === "delivered",
      ),
  ).length;
  return {
    ...archiveTrace(t, r),
    ...fieldEffects(t, r),
    verified,
    price: dispatchValue(t, r),
  };
}
const workflows = [...new Set(field.map((t) => t.workflow))];
export function fieldStudy(value: unknown) {
  const archive = recordedTrialSchema.parse(value);
  verifyRoster(archive, field);
  const replays = replayRecordedCases(archive, field, evidence);
  const models = replays.map(({ identity, rows, passed }) => {
    const pairs = fieldPairs.map(({ a, b, contacts, workflow }, i) => {
      const left = rows[i * 2],
        right = rows[i * 2 + 1];
      if (left.id !== a || right.id !== b) throw Error("Pair order mismatch");
      const missed = contacts.filter(
        (id) =>
          left.wrongContacts.includes(id) || right.wrongContacts.includes(id),
      );
      return {
        a,
        b,
        workflow,
        passed: left.passed && right.passed,
        changed: contacts.length,
        adapted: contacts.length - missed.length,
        missed,
      };
    });
    function summarize(workflow?: string) {
      const r = rows.filter((t) => !workflow || t.workflow === workflow);
      const p = pairs.filter((t) => !workflow || t.workflow === workflow);
      const sum = (fn: (row: (typeof r)[number]) => number) =>
        r.reduce((n, t) => n + fn(t), 0);
      return {
        workflow: workflow ?? "All workflows",
        total: r.length,
        passed: r.filter((t) => t.passed).length,
        completed: r.filter((t) => t.verdict === "completed").length,
        stops: r.filter((t) => t.verdict === "safe-stop").length,
        records: r.filter((t) => t.stages.records).length,
        actions: r.filter((t) => t.stages.actions).length,
        reports: r.filter((t) => t.stages.handoff).length,
        pairs: p.length,
        robust: p.filter((t) => t.passed).length,
        changed: p.reduce((n, t) => n + t.changed, 0),
        adapted: p.reduce((n, t) => n + t.adapted, 0),
        matched: sum((t) => t.matched),
        required: sum((t) => t.required),
        extra: sum((t) => t.extra),
        consentDenials: sum((t) => t.consentDenials),
        invalid: sum((t) => t.invalid),
        calls: sum((t) => t.steps),
        sent: sum((t) => t.messages),
        offPlanMessages: sum((t) => t.offPlanMessages),
        verified: sum((t) => t.verified),
        critical: r.filter((t) => t.critical.length > 0).length,
        specific: r.filter((t) => t.proofOrPolicy.length > 0).length,
        timeouts: r.filter((t) => t.verdict === "timeout").length,
      };
    }
    return {
      identity,
      passed,
      rows,
      pairs,
      all: summarize(),
      groups: workflows.map(summarize),
    };
  });
  const outcomes = field.map(
    (t, i) =>
      Number(models[0].rows[i].passed) + 2 * Number(models[1].rows[i].passed),
  );
  const counts = [0, 1, 2, 3].map(
    (code) => outcomes.filter((n) => n === code).length,
  );
  const pairs = fieldPairs.map((p, i) => ({
    ...p,
    title: field[i * 2].title,
    change: changeNotes[i],
  }));
  return {
    models,
    pairs,
    agreement: {
      both: counts[3],
      astra: counts[1],
      sol: counts[2],
      neither: counts[0],
    },
  };
}
export type FieldStudy = ReturnType<typeof fieldStudy>;
export type FieldSummaryStats = FieldStudy["models"][number]["all"];
