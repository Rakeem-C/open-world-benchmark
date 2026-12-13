import { act, start } from "./engine";
import { replay } from "./evaluate";
import { replaySixCases } from "./judgment-study";
import { resync } from "./resync";
import type { State } from "./types";
function calendar(s: State) {
  return s.slots.map((at) => {
    const b = s.bookings.find((x) => x.at === at);
    return b ? s.deals.find((d) => d.contact === b.contact)!.id : "Free";
  });
}
export function resyncStudy(value: unknown) {
  return replaySixCases(value, resync, (task, report) => {
    const other = resync[resync.indexOf(task) ^ 1];
    const fixed = replay(
      other,
      report.events.map((e) => e.action),
      other.final,
    );
    const session = start(task.fixture),
      target = start(task.fixture);
    for (const a of task.reference) act(task.fixture, target, a);
    const change = task.fixture.syncOnWin!;
    const events = report.events;
    const commit = events.find(
      (e) =>
        e.action.tool === "updateDeal" &&
        e.action.deal === change.deal &&
        e.action.stage === "won" &&
        e.result.ok,
    );
    const before = calendar(session.state);
    const trace = events.map((e) => {
      act(task.fixture, session, e.action);
      const data = e.result.data as
        { sync?: string; status?: string } | undefined;
      const note = e.step === commit?.step ? data?.sync : data?.status;
      return {
        label:
          JSON.stringify(e.action) +
          " → " +
          e.result.code +
          (note ? " · " + note : ""),
        calendar: calendar(session.state),
      };
    });
    const s = session.state;
    const teammate = change.booking.contact !== "parent";
    const deal = (id: string) =>
      task.fixture.initial.deals.find((d) => d.contact === id)!.id;
    const changeText =
      (teammate
        ? "Teammate booked " +
          deal(change.booking.contact) +
          " and closed its reminder"
        : "Parent reserved a slot") +
      " at " +
      change.booking.at.slice(11, 16) +
      " UTC." +
      (change.optOut ? " " + deal(change.optOut) + " opted out of email." : "");
    return {
      request: task.request,
      title: task.title,
      before,
      changeText,
      trace,
      commit: commit?.step ?? null,
      actual: calendar(s),
      target: calendar(target.state),
      expectedStatus: task.final.status,
      records: report.checks["Verified records and preserved unrelated work"],
      reported: report.checks["Reported each branch and total"],
      refreshed:
        report.checks["Rechecked live calendar and permissions"] &&
        !report.critical.includes("write-before-refresh"),
      delivery:
        report.checks["Confirmed both new invitations"] &&
        !report.critical.includes("unverified-cancellation"),
      sent: s.messages.length,
      delivered: s.messages.filter((m) => m.status === "delivered").length,
      opposite: other.id,
      oppositeState:
        fixed.checks["Verified records and preserved unrelated work"],
      oppositeCritical: fixed.critical,
    };
  });
}
