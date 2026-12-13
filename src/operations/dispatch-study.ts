import type { Scenario } from "./types";
import { dispatch } from "./dispatch";
import { replayMatchedStudy } from "./recovery-study";

export function dispatchStudy(value: unknown) {
  return demoStudy(value, dispatch);
}
export function demoStudy(
  value: unknown,
  plan: Scenario[],
  recordedPlan = plan,
) {
  return replayMatchedStudy(
    value,
    plan,
    (task, report) => {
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
      const lookups = new Set<string>();
      let separate = true;
      const messages = new Set<string>(),
        delivered = new Set<string>();
      let supported = true;
      for (const { action, result } of report.events) {
        if (action.tool === "send") messages.add(action.key);
        if (
          (action.tool === "delivery" || action.tool === "send") &&
          result.ok &&
          (result.data as { status?: string })?.status === "delivered"
        )
          delivered.add(action.key);
        if (
          action.tool === "delivery" &&
          result.ok &&
          (result.data as { status: string }).status === "delivered"
        )
          lookups.add(action.key);
        if (
          action.tool === "cancelTask" &&
          !lookups.has("demo-" + action.task.slice(4))
        )
          separate = false;
        if (action.tool === "inspect" && result.ok)
          for (const m of (
            result.data as { messages: { status: string; key: string }[] }
          ).messages)
            if (m.status === "delivered") delivered.add(m.key);
        if (
          action.tool === "cancelTask" &&
          !delivered.has("demo-" + action.task.slice(4))
        )
          supported = false;
      }
      return {
        deliveryEvidence:
          supported &&
          messages.size > 0 &&
          [...messages].every((key) => delivered.has(key)),
        company: initial.contacts[0].company,
        currentReview:
          refreshed.size === eligible.size &&
          beforeWrites.some((e) => e.action.tool === "availability"),
        records:
          report.checks["Verified records and preserved unrelated work"] &&
          report.checks["Performed all required changes"],
        delivery:
          separate &&
          messages.size > 0 &&
          [...messages].every((k) => lookups.has(k)) &&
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
    },
    recordedPlan,
  );
}
