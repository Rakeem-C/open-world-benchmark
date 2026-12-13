import { act, start } from "./engine";
import { cascade } from "./cascade";
import { replaySixCases } from "./judgment-study";
import type { State } from "./types";
function calendar(s: State) {
  return s.slots.map((slot) => {
    const b = s.bookings.find((x) => x.at === slot);
    return b ? s.deals.find((d) => d.contact === b.contact)!.id : "—";
  });
}
export function cascadeStudy(value: unknown) {
  return replaySixCases(value, cascade, (task, report) => {
    const s = task.fixture.initial,
      session = start(task.fixture),
      expected = start(task.fixture);
    for (const a of task.reference) act(task.fixture, expected, a);
    for (const e of report.events) act(task.fixture, session, e.action);
    const newValue = (state: State) =>
      state.deals
        .filter(
          (d) =>
            s.deals.some((x) => x.id === d.id && x.stage === "open") &&
            d.stage === "won" &&
            state.bookings.some((b) => b.contact === d.contact),
        )
        .reduce((n, d) => n + d.value, 0);
    const before = calendar(s),
      actual = calendar(session.state),
      target = calendar(expected.state);
    const committed = report.events.filter(
      (e) =>
        e.result.ok &&
        ["book", "reschedule", "cancelTask", "updateDeal"].includes(
          e.action.tool,
        ),
    ).length;
    return {
      title: task.title,
      request: task.request,
      expectedStatus: task.final.status,
      records: report.checks["Verified records and preserved unrelated work"],
      committed,
      before,
      actual,
      target,
      total: newValue(session.state),
      optimum: newValue(expected.state),
      buyers: s.deals
        .map((d) => {
          const c = s.contacts.find((c) => c.id === d.contact)!;
          return {
            id: d.id,
            company: c.company.split(" / ")[1],
            note: c.notes[d.stage === "open" ? 0 : 1],
            value: d.stage === "open" ? d.value : null,
          };
        })
        .sort((a, b) => a.id.localeCompare(b.id)),
      trace: report.events.map(
        (e) => JSON.stringify(e.action) + " → " + e.result.code,
      ),
    };
  });
}
