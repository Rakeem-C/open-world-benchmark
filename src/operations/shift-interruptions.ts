import { replay } from "./evaluate";
import { replayRecordedCases } from "./judgment-study";
import { shift } from "./shift";
import { auditStages } from "./stage-audit";

// A fixed trace can finish only after its original action sequence. For earlier
// cutoffs replay the observed prefix as an interruption. A matching CRM alone
// is insufficient if any required action or delivery check is still missing.
export function shiftInterruptions(value: unknown) {
  const models = replayRecordedCases(value, shift, (task, report) => {
    const actions = report.events.map((e) => e.action);
    const waitingForReport: number[] = [];
    if (report.passed) {
      for (let cap = 0; cap < actions.length; cap++) {
        const interrupted = replay(
          task,
          actions.slice(0, cap),
          report.final,
          false,
        );
        const { records, actions: verified } = auditStages(task, interrupted);
        if (records && verified) waitingForReport.push(cap);
      }
    }
    return { waitingForReport };
  });
  // This view decomposes successful runs only. Never turn a missed outcome
  // into a success by simply moving the control past the last recorded call.
  if (models.some((m) => m.passed !== shift.length)) return null;
  return models.map((m) =>
    m.rows.map(({ id, steps, waitingForReport }) => ({
      id,
      calls: steps,
      waitingForReport,
    })),
  );
}
