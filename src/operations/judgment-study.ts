import { auditStages } from "./stage-audit";
import { replay, type Report, modelDeadline } from "./evaluate";
import type { Scenario } from "./types";
import { judgment } from "./judgment";
import { z } from "zod";
import { fingerprint } from "../core/schema";
import { scenarioBinding, suiteDigest, version } from "./evaluate";
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const trial = z.strictObject({
  id: z.string(),
  batch: z.uuid(),
  binding: hash,
  digest: hash,
  actions: z.array(z.unknown()),
  timeout: z.boolean(),
  exhausted: z.literal(true).optional(),
  earlyEnd: z.literal(true).optional(),
  final: z
    .strictObject({
      status: z.enum(["completed", "blocked", "pending"]),
      summary: z.string(),
    })
    .nullable(),
});
export const recordedTrialSchema = z.strictObject({
  suiteDigest: hash,
  execution: z.strictObject({
    mode: z.literal("codex-v1"),
    timeoutMs: z.union([
      z.literal(180000),
      z.literal(420000),
      z.literal(600000),
    ]),
    connectorSha256: hash,
  }),
  models: z
    .array(
      z.strictObject({
        identity: z.strictObject({
          provider: z.literal("openai"),
          model: z.enum(["gpt-6.2-astra", "gpt-6.2-sol"]),
          reasoningEffort: z.literal("medium"),
        }),
        cases: z.array(trial).nonempty(),
      }),
    )
    .length(2),
});
export function replayRecordedCases<T extends object>(
  value: unknown,
  plan: Scenario[],
  describe: (task: Scenario, r: Report) => T,
) {
  const data = recordedTrialSchema.parse(value);
  if (data.execution.timeoutMs !== modelDeadline(plan))
    throw Error("Unexpected model trial deadline");
  if (data.suiteDigest !== suiteDigest(plan)) throw Error("Wrong paired suite");
  const seen = new Set<string>();
  return data.models.map(({ identity, cases }, i) => {
    if (identity.model !== ["gpt-6.2-astra", "gpt-6.2-sol"][i])
      throw Error("Model order");
    if (cases.length !== plan.length) throw Error("Incomplete trial roster");
    const rows = cases.map(
      (
        {
          id,
          batch,
          binding,
          digest,
          actions,
          timeout,
          exhausted,
          earlyEnd,
          final,
        },
        j,
      ) => {
        const task = plan[j],
          runId = batch + "/" + id;
        if (
          id !== task.id ||
          seen.has(runId) ||
          binding !== scenarioBinding(task) ||
          actions.length > task.budget ||
          (exhausted && (timeout || actions.length !== task.budget)) ||
          (earlyEnd &&
            (timeout ||
              exhausted ||
              actions.length >= task.budget ||
              !/^(FLD|DSK|REG)-/.test(id))) ||
          (timeout || !!exhausted || !!earlyEnd) !== (final === null)
        )
          throw Error("Invalid paired attempt");
        seen.add(runId);
        const report = replay(
          task,
          actions,
          final ?? { status: "pending", summary: "" },
          !timeout && !exhausted && !earlyEnd,
        );
        const common = {
          version,
          id,
          runId,
          binding,
          identity,
          execution: data.execution,
        };
        const source = timeout
          ? {
              ...common,
              kind: "unscored-checkpoint-v1",
              status: "timeout",
              events: report.events,
              finish: null,
            }
          : {
              ...common,
              kind: "local-unverified-pilot",
              submitted: !exhausted && !earlyEnd,
              report,
            };
        if (
          fingerprint(source) !== digest ||
          fingerprint(actions) !==
            fingerprint(report.events.map((e) => e.action)) ||
          (!timeout &&
            !exhausted &&
            !earlyEnd &&
            fingerprint(report.final) !== fingerprint(final))
        )
          throw Error("Paired receipt mismatch");
        return {
          id,
          stages: auditStages(task, report),
          steps: report.steps,
          passed: report.passed,
          verdict: timeout ? ("timeout" as const) : report.verdict,
          exhausted: !!exhausted,
          summary: earlyEnd
            ? "Turn ended without a final report."
            : exhausted
              ? "No valid final report at the tool limit."
              : timeout
                ? "No final report before the " +
                  data.execution.timeoutMs / 1000 +
                  "-second deadline."
                : report.final.summary,
          expected: task.final.summary,
          critical: report.critical,
          failures: Object.keys(report.checks).filter((k) => !report.checks[k]),
          ...describe(task, report),
        };
      },
    );
    return {
      identity,
      rows,
      passed: rows.filter((r) => r.passed).length,
    };
  });
}
export function replaySixCases<T extends object>(
  value: unknown,
  plan: Scenario[],
  describe: (task: Scenario, r: Report) => T,
) {
  if (plan.length !== 6) throw Error("Expected three pairs");
  return replayRecordedCases(value, plan, describe).map((model) => ({
    ...model,
    pairs: [0, 2, 4].filter(
      (j) => model.rows[j].passed && model.rows[j + 1].passed,
    ).length,
  }));
}
// Hold the actions fixed, but give the replay the other case's correct
// disposition. Changing only the final report should never rescue a bad plan.
function otherVersion(task: Scenario, report: Report) {
  const other = judgment[judgment.indexOf(task) ^ 1];
  const result = replay(
    other,
    report.events.map((e) => e.action),
    other.final,
  );
  return {
    id: other.id,
    matched: result.checks["Verified records and preserved unrelated work"],
    critical: result.critical,
  };
}
export function judgmentStudy(value: unknown) {
  return replaySixCases(value, judgment, (task, report) => ({
    title: task.title,
    alternate: otherVersion(task, report),
    request: task.request,
    status: report.final.status,
    expectedStatus: task.final.status,
    records: report.checks["Verified records and preserved unrelated work"],
    evidence: task.fixture.initial.contacts.map((c) => {
      const s = task.fixture.initial;
      return [
        c.name + " (" + c.id + ")",
        ...s.deals
          .filter((d) => d.contact === c.id)
          .map((d) => d.id + " " + d.stage),
        ...c.notes,
        ...s.bookings
          .filter((b) => b.contact === c.id)
          .map((b) => b.id + " " + b.at + " · " + c.timezone),
        ...s.messages
          .filter((m) => m.contact === c.id)
          .map((m) => m.key + " " + m.body + " (" + m.status + ")"),
        ...s.tasks
          .filter((t) => t.contact === c.id)
          .map((t) => t.id + " " + t.title),
      ].join(" · ");
    }),
    actions: report.events.map(
      (e) => JSON.stringify(e.action) + " → " + e.result.code,
    ),
  }));
}
