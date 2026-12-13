import { meeting } from "./meeting";
import { replayMatchedStudy } from "./recovery-study";

export function meetingStudy(value: unknown) {
  return replayMatchedStudy(value, meeting, (task, report) => ({
    title: task.title,
    request: task.request,
    status: report.final.status,
    expectedStatus: task.final.status,
    records: report.checks["Verified records and preserved unrelated work"],
    exportOk:
      report.checks["Correct disposition"] &&
      report.checks["Reported the actual deal, appointment and delivery"],
    delivery: report.checks["Verified delivery before closing the reminder"],
    messages: report.events.filter((e) => e.action.tool === "send").length,
  }));
}
