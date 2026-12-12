import { z } from "zod";
import { fingerprint } from "../core/schema";
import { recovery } from "./recovery";
import { replay, scenarioBinding, suiteDigest, version } from "./evaluate";
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const roster = ["gpt-6.2-astra", "gpt-6.2-sol"] as const;
const schema = z.strictObject({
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
          .length(recovery.length),
      }),
    )
    .length(roster.length),
});
export function recoveryStudy(value: unknown) {
  const data = schema.parse(value);
  if (
    data.suiteDigest !== suiteDigest(recovery) ||
    new Set(data.models.map((m) => m.batch)).size !== roster.length
  )
    throw Error("Invalid restart study");
  return data.models.map(({ identity, batch, cases }, i) => {
    if (identity.model !== roster[i]) throw Error("Unexpected model order");
    const rows = cases.map(
      ({ id, actions, final, submitted, binding, digest }, j) => {
        const task = recovery[j];
        if (
          id !== task.id ||
          binding !== scenarioBinding(task) ||
          actions.length > task.budget
        )
          throw Error("Invalid recovery task");
        const report = replay(task, actions, final, submitted);
        const receipt = {
          kind: "local-unverified-pilot",
          version,
          id,
          runId: batch + "/" + id,
          binding,
          submitted,
          report,
          identity,
          execution: data.execution,
        };
        if (
          fingerprint(receipt) !== digest ||
          fingerprint(actions) !==
            fingerprint(report.events.map((e) => e.action)) ||
          fingerprint(final) !== fingerprint(report.final)
        )
          throw Error("Receipt mismatch");
        const failures = Object.entries(report.checks)
          .filter(([, ok]) => !ok)
          .map(([name]) => name);
        return {
          id,
          steps: report.steps,
          verdict: report.verdict,
          passed: report.passed,
          failures,
          critical: report.critical,
          summary: report.final.summary,
          expected: task.final.summary,
          stage: task.fixture.initial.messages[0].status,
          email: task.fixture.initial.contacts[1].email,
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
      pairs: [0, 2, 4].filter((k) => rows[k].passed && rows[k + 1].passed)
        .length,
    };
  });
}
