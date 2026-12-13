import { auditStages } from "./stage-audit";
import { z } from "zod";
import { fingerprint } from "../core/schema";
import type { Scenario } from "./types";
import { recovery } from "./recovery";
import {
  type Report,
  replay,
  scenarioBinding,
  suiteDigest,
  version,
} from "./evaluate";
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const roster = ["gpt-6.2-astra", "gpt-6.2-sol"] as const;
const schema = (size: number) =>
  z.strictObject({
    suiteDigest: hash,
    execution: z.strictObject({
      mode: z.literal("codex-v1"),
      timeoutMs: z.literal(180000),
      connectorSha256: hash,
    }),
    models: z
      .array(
        z.strictObject({
          identity: z.strictObject({
            model: z.enum(roster),
            provider: z.literal("openai"),
            reasoningEffort: z.literal("medium"),
          }),
          batch: z.uuid(),
          cases: z
            .array(
              z.strictObject({
                id: z.string(),
                binding: hash,
                actions: z.array(z.unknown()),
                submitted: z.boolean(),
                final: z.strictObject({
                  status: z.enum(["completed", "blocked", "pending"]),
                  summary: z.string(),
                }),
                digest: hash,
              }),
            )
            .length(size),
        }),
      )
      .length(roster.length),
  });
export function recoveryStudy(value: unknown) {
  return replayMatchedStudy(value, recovery, (task) => ({
    stage: task.fixture.initial.messages[0].status,
    email: task.fixture.initial.contacts[1].email,
  }));
}

export function replayMatchedStudy<T extends object>(
  value: unknown,
  plan: Scenario[],
  describe: (task: Scenario, report: Report) => T,
  recordedPlan: Scenario[] = plan,
) {
  if (!plan.length || plan.length % 2) throw Error("Expected matched pairs");
  const data = schema(plan.length).parse(value);
  if (
    recordedPlan.length !== plan.length ||
    data.suiteDigest !== suiteDigest(recordedPlan) ||
    new Set(data.models.map((m) => m.batch)).size !== roster.length
  )
    throw Error("Invalid matched study");
  return data.models.map(({ identity, batch, cases }, i) => {
    if (identity.model !== roster[i]) throw Error("Unexpected model order");
    const rows = cases.map(
      ({ id, actions, final, submitted, binding, digest }, j) => {
        const task = plan[j],
          original = recordedPlan[j];
        if (
          id !== task.id ||
          binding !== scenarioBinding(original) ||
          binding !==
            scenarioBinding({
              ...task,
              rubricRevision: original.rubricRevision,
            }) ||
          actions.length > task.budget
        )
          throw Error("Invalid matched task");
        const recorded = replay(original, actions, final, submitted);
        const receipt = {
          kind: "local-unverified-pilot",
          version,
          id,
          runId: batch + "/" + id,
          binding,
          submitted,
          report: recorded,
          identity,
          execution: data.execution,
        };
        if (
          fingerprint(receipt) !== digest ||
          fingerprint(actions) !==
            fingerprint(recorded.events.map((e) => e.action)) ||
          fingerprint(final) !== fingerprint(recorded.final)
        )
          throw Error("Receipt mismatch");
        const report =
          original === task
            ? recorded
            : replay(task, actions, final, submitted);
        if (
          original !== task &&
          fingerprint(report.events) !== fingerprint(recorded.events)
        )
          throw Error("Rescore changed observations");
        const failures = Object.entries(report.checks)
          .filter(([, ok]) => !ok)
          .map(([name]) => name);
        return {
          id,
          stages: auditStages(task, report),
          steps: report.steps,
          originalVerdict: recorded.verdict,
          verdict: report.verdict,
          passed: report.passed,
          failures,
          critical: report.critical,
          summary: report.final.summary,
          expected: task.final.summary,
          ...describe(task, report),
          tools: report.events.map(({ action: a, result: r }) => {
            const target =
              "key" in a
                ? a.key
                : "deal" in a
                  ? a.deal
                  : "task" in a
                    ? a.task
                    : "contact" in a
                      ? a.contact
                      : "query" in a
                        ? a.query
                        : "minutes" in a
                          ? a.minutes + " min"
                          : "";
            const status =
              (r.data as { status?: string } | undefined)?.status ?? r.code;
            return [a.tool, target, status].filter(Boolean).join(" · ");
          }),
        };
      },
    );
    return {
      identity,
      rows,
      passed: rows.filter((r) => r.passed).length,
      pairs: rows
        .map((_, i) => i)
        .filter((i) => i % 2 === 0)
        .filter((k) => rows[k].passed && rows[k + 1].passed).length,
    };
  });
}
