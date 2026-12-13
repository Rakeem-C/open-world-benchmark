import { handoff, handoffV1 } from "./handoff";
import { cases } from "./public-roster";
import { replayRecordedCases } from "./judgment-study";
import { replay } from "./evaluate";
import { auditStages } from "./stage-audit";

export const changedBriefs = handoffV1.filter(
  (t, i) => t.request !== cases[i].request,
);
export function handoffStudy(data: unknown) {
  const models = replayRecordedCases(data, changedBriefs, (task, report) => {
    const current = handoff.find((t) => t.id === task.id)!;
    const rescored = replay(
      current,
      report.events.map((e) => e.action),
      report.final,
      report.checks["Submitted a final report within budget"],
    );
    return {
      request: task.request,
      title: task.title,
      trace: report.events.map(
        (e) => JSON.stringify(e.action) + " → " + e.result.code,
      ),
      corrected: rescored.verdict,
      nowPasses: rescored.passed,
      currentStages: auditStages(current, rescored),
      misses: Object.keys(rescored.checks).filter((k) => !rescored.checks[k]),
    };
  });
  return models.map((m) => ({
    ...m,
    updated: m.rows.filter((r) => r.nowPasses).length,
    records: m.rows.filter((r) => r.currentStages.records).length,
  }));
}
