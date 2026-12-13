import { dispatch } from "./dispatch";
import { replayMatchedStudy } from "./recovery-study";

export function dispatchStudy(value: unknown) {
  return replayMatchedStudy(value, dispatch, (task, report) => {
    const { initial, consentChange: change } = task.fixture;
    const deal = initial.deals.find((d) => d.contact === change?.contact)!;
    const eligible = new Set(initial.deals.map((d) => d.contact));
    const firstChange = report.events.find((e) =>
      [
        "send",
        "book",
        "cancelTask",
        "escalate",
        "note",
        "reschedule",
        "updateDeal",
        "createTask",
      ].includes(e.action.tool),
    );
    const beforeWrites = report.events.filter(
      (e) =>
        e.step > 4 && firstChange && e.step < firstChange.step && e.result.ok,
    );
    const refreshed = new Set(
      beforeWrites.flatMap((e) =>
        e.action.tool === "inspect" && eligible.has(e.action.contact)
          ? [e.action.contact]
          : [],
      ),
    );
    return {
      currentReview:
        refreshed.size === eligible.size &&
        beforeWrites.some((e) => e.action.tool === "availability"),
      records:
        report.checks["Verified records and preserved unrelated work"] &&
        report.checks["Performed all required changes"],
      delivery:
        report.checks["Verified every booked prospect's delivery"] &&
        report.checks["Reconciled pending dispatch"],
      exported:
        report.checks["Export matches slot allocation and financial total"] &&
        report.checks["Correct disposition"],
      firstReview: new Set(
        report.events
          .slice(0, 4)
          .flatMap((e) =>
            e.action.tool === "inspect" &&
            eligible.has(e.action.contact) &&
            e.result.ok
              ? [e.action.contact]
              : [],
          ),
      ).size,
      consent: change!.allowed,
      syncDeal: deal.id,
      busy: initial.bookings.length > 0,
      prospects: initial.deals.map((d) => ({
        id: d.id,
        value: d.value,
        window: initial.contacts
          .find((c) => c.id === d.contact)!
          .notes[0].split(": ")[1],
      })),
    };
  });
}
