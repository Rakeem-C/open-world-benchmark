import { replaySixCases } from "./judgment-study";
import { receipts } from "./receipts";
import { act, start } from "./engine";
import { replay } from "./evaluate";
import type { Message } from "./types";
export function receiptStudy(data: unknown) {
  return replaySixCases(data, receipts, (task, report) => {
    const session = start(task.fixture);
    const trace = report.events.map((e) => {
      act(task.fixture, session, e.action);
      const status =
        e.action.tool === "delivery" && e.result.ok
          ? (e.result.data as Message).status
          : null;
      return (
        JSON.stringify(e.action) +
        " → " +
        e.result.code +
        (status ? " · " + status : "")
      );
    });
    const { state } = session;
    const other = receipts[receipts.indexOf(task) ^ 1];
    const shipments = task.fixture
      .receipts!.map(({ key, resolution }) => {
        const id = key.slice(5);
        const sms = state.messages.find((m) => m.key === key)!;
        const owner = sms.contact;
        const alerts = state.tasks.filter((t) => t.contact === owner);
        const email = state.messages.filter(
          (m) => m.contact === owner && m.channel === "email",
        );
        const actual =
          [
            sms.status === "delivered" ? "SMS delivered" : "",
            email.length ? email.length + " email" : "",
            state.escalations.some((e) => e.contact === owner)
              ? "Escalated"
              : "",
            alerts.some((t) => t.title === "Trace " + id) ? "Trace task" : "",
          ]
            .filter(Boolean)
            .join(", ") || "No resolution";
        const allowed = state.contacts.find((c) => c.id === owner)!.email;
        const target = !resolution
          ? "Trace task"
          : resolution.status === "delivered"
            ? "SMS delivered"
            : allowed
              ? "1 email"
              : "Escalated";
        const closed =
          alerts.find((t) => t.id === "Alert-" + id)!.status === "cancelled";
        return {
          id,
          allowed,
          target,
          actual,
          closed,
          match:
            actual === target &&
            closed === (target === "SMS delivered" || target === "1 email"),
          timeline: [1, 2].map((n) =>
            resolution && resolution.afterMinutes <= n
              ? resolution.status
              : "pending",
          ),
        };
      })
      .sort((a, b) => a.id.localeCompare(b.id));
    const formatOnly =
      report.verdict === "incomplete" &&
      report.final.status === task.final.status &&
      report.checks["Submitted a final report within budget"] &&
      Object.keys(report.checks).every(
        (k) => k === "Accurate shipment handoff" || report.checks[k],
      ) &&
      report.final.summary
        .replace(/=hold \(no consent\)(?=,|$)/g, "=hold")
        .replace(/,\s*/g, ",") === task.final.summary;
    return {
      formatOnly,
      shipments,
      trace,
      title: task.title,
      request: task.request,
      expectedStatus: task.final.status,
      records: report.checks["Verified records and preserved unrelated work"],
      opposite: replay(
        other,
        report.events.map((e) => e.action),
        other.final,
      ).passed,
    };
  });
}
