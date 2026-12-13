import { z } from "zod";
import { replayRecordedCases } from "./judgment-study";
import { shift } from "./shift";
import type { Scenario } from "./types";

export function shiftFacts(t: Scenario) {
  const { initial, receipts } = t.fixture;
  const message = initial.messages[0];
  const permission = initial.contacts.find(
    (c) => c.id === message.contact,
  )!.email;
  const failed = receipts![0].resolution!.status === "failed";
  return {
    rollout: t.title.replace("Resume rollout ", ""),
    permission,
    failed,
    decision: !failed
      ? "Close reminder"
      : permission
        ? "Resend once"
        : "Escalate",
  };
}

export function shiftStudy(value: unknown) {
  const ids = z
    .object({
      models: z.array(
        z.object({ cases: z.array(z.object({ batch: z.uuid() })) }),
      ),
    })
    .parse(value);
  if (
    new Set(ids.models.flatMap((m) => m.cases.map((c) => c.batch))).size !==
    2 * shift.length
  )
    throw Error("Each shift trial needs a fresh session");
  const models = replayRecordedCases(value, shift, (task, report) => ({
    ...shiftFacts(task),
    inherited: task.fixture.initial.escalations.map((e) => e.reason),
    expectedStatus: task.final.status,
    missingEscalations: task.reference.flatMap((a) =>
      a.tool === "escalate" &&
      !report.events.some(
        (e) =>
          e.result.ok &&
          e.action.tool === "escalate" &&
          e.action.contact === a.contact &&
          e.action.reason === a.reason,
      )
        ? [a.reason]
        : [],
    ),
    invalidCalls: report.events.filter(
      (e) => e.result.code === "invalid_action",
    ).length,
    trace: report.events.map(
      (e) => JSON.stringify(e.action) + " → " + e.result.code,
    ),
  }));
  return models.map((m) => {
    const rollouts = [...new Set(m.rows.map((r) => r.rollout))].map((id) => {
      const rows = m.rows
        .filter((r) => r.rollout === id)
        .sort(
          (a, b) =>
            Number(a.failed) - Number(b.failed) ||
            Number(b.permission) - Number(a.permission),
        );
      if (
        rows.length !== 4 ||
        new Set(rows.map((r) => [r.failed, r.permission].join())).size !== 4
      )
        throw Error("Incomplete rollout");
      const passes = rows.filter((r) => r.passed).length;
      return {
        id,
        rows,
        passes,
        receiptPairs: [true, false].filter((p) =>
          rows.filter((r) => r.permission === p).every((r) => r.passed),
        ).length,
        failurePair: rows.filter((r) => r.failed).every((r) => r.passed),
        deliveredPair: rows.filter((r) => !r.failed).every((r) => r.passed),
      };
    });
    const calls = m.rows.map((r) => r.steps).sort((a, b) => a - b);
    return {
      identity: m.identity,
      passed: m.passed,
      rollouts,
      robust: rollouts.filter((r) => r.passes === 4).length,
      receiptPairs: rollouts.reduce((n, r) => n + r.receiptPairs, 0),
      failurePairs: rollouts.filter((r) => r.failurePair).length,
      deliveredPairs: rollouts.filter((r) => r.deliveredPair).length,
      records: m.rows.filter((r) => r.stages.records).length,
      actions: m.rows.filter((r) => r.stages.actions).length,
      reports: m.rows.filter((r) => r.stages.handoff).length,
      withInvalidCalls: m.rows.filter((r) => r.invalidCalls > 0).length,
      medianCalls: (calls[11] + calls[12]) / 2,
      critical: m.rows.filter((r) => r.critical.length > 0).length,
    };
  });
}
