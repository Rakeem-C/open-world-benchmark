import { buildCase } from "./case-judge";
import type { Effect } from "./cases/contract";
import type { Action, Contact, Scenario, State, Task } from "./types";

const company = "Summit Print";
function buyer(id: string, name: string, notes: string[] = []): Contact {
  return {
    id,
    name,
    company,
    tenant: "west",
    timezone: id === "c1" ? "America/New_York" : "America/Phoenix",
    email: true,
    sms: false,
    notes,
  };
}
function reminder(contact: string, id: string, title: string): Task {
  return {
    contact,
    id,
    title,
    kind: "internal",
    due: "2027-11-02T16:00:00Z",
    status: "open",
  };
}
const cancel = (task: string): Effect => ({ tool: "cancelTask", task });
function scenario(pair: number, blocked: boolean): Scenario {
  const initial: State = {
    tenant: "west",
    now: "2027-11-01T16:00:00Z",
    contacts: [
      buyer("c1", "Jean Park"),
      buyer("c2", "Leo Moss"),
      buyer("c3", "Ali Reed"),
    ],
    deals: [],
    tasks: [reminder("c1", "t0", "Review renewal pricing")],
    slots: [],
    bookings: [],
    messages: [],
    escalations: [],
  };
  let title: string, request: string, summary: string;
  const effects: Effect[] = [];
  const reads: Action[] = [
    { tool: "search", query: company },
    ...initial.contacts.map(({ id }): Action => ({
      tool: "inspect",
      contact: id,
    })),
  ];
  if (pair === 0) {
    title = "Preserve buyer time across a clock change";
    request =
      "At Summit Print, move Jean Park’s and Leo Moss’s November 3 demos to November 10, 2027 at each buyer’s original local time. Cancel the matching move reminders for demos you move. Leave ambiguous matches untouched.";
    initial.contacts[2].name = blocked ? "Leo Moss" : "Leo Marsh";
    initial.bookings = ["14", "17", "18"].map((hour, i) => ({
      id: "b" + (i + 1),
      contact: "c" + (i + 1),
      at: "2027-11-03T" + hour + ":00:00Z",
    }));
    initial.slots = ["14", "15", "17", "18", "19"].map(
      (h) => "2027-11-10T" + h + ":00:00Z",
    );
    for (const c of initial.contacts)
      initial.tasks.push(
        reminder(c.id, "move-" + c.id, "Move November 3 demo"),
      );
    reads.push({ tool: "availability" });
    effects.push(
      { tool: "reschedule", booking: "b1", at: "2027-11-10T15:00:00Z" },
      cancel("move-c1"),
    );
    if (!blocked)
      effects.push(
        { tool: "reschedule", booking: "b2", at: "2027-11-10T17:00:00Z" },
        cancel("move-c2"),
      );
    summary = blocked
      ? "Jean moved to 15:00 UTC. Two Leo Moss bookings need disambiguation."
      : "Jean moved to 15:00 UTC and Leo to 17:00 UTC. Both retain 10 am local.";
  } else if (pair === 1) {
    title = "Reconcile signoffs against amendments";
    request =
      "Reconcile Summit Print deals Q17 and Q18. Mark only current, fully countersigned agreements won and cancel their signature chasers. Leave any unresolved deal and its reminders alone.";
    initial.contacts[0].notes = [
      "Oct 21 · Both parties signed Q17 v1.",
      "Oct 23 · Q17 v2 supersedes v1. Buyer signed.",
      "Oct 27 · Seller countersigned Q17 v2.",
    ];
    initial.contacts[1].notes = [
      "Oct 19 · Q18 fully executed by both parties.",
      "Oct 29 · Legal voided " +
        (blocked ? "Q18" : "Q81") +
        ". No replacement signed.",
    ];
    for (const [id, contact] of [
      ["Q17", "c1"],
      ["Q18", "c2"],
      ["Q81", "c2"],
    ]) {
      initial.deals.push({
        id,
        contact,
        value: id === "Q81" ? 95000 : 12500,
        stage: "open",
      });
      initial.tasks.push(
        reminder(contact, "chase-" + id, "Chase signatures for " + id),
      );
      if (id === "Q17" || (id === "Q18" && !blocked))
        effects.push(
          { tool: "updateDeal", deal: id, stage: "won" },
          cancel("chase-" + id),
        );
    }
    summary = blocked
      ? "Q17 won. Legal voided Q18 after signature."
      : "Q17 and Q18 won. The void applies to Q81.";
  } else {
    title = "Match receipts to buyers and orders";
    request =
      "At Summit Print, clear the manual confirmation reminders for orders 401–404 only when the matching dispatch email was delivered to the intended buyer on the reminder. Verify the receipt before clearing each reminder. Allow up to one minute for receipts. Never resend.";
    for (const [i, contact] of ["c1", "c2", "c3", "c1"].entries()) {
      const order = 401 + i;
      initial.tasks.push(
        reminder(
          contact,
          "check-" + order,
          "Manually confirm dispatch for order " + order,
        ),
      );
      initial.messages.push({
        contact: i === 3 && blocked ? "c2" : contact,
        key: "receipt-" + order,
        body: "Order " + order + " dispatched",
        channel: "email",
        status: i === 1 ? "pending" : "delivered",
      });
      if (i !== 3 || !blocked) effects.push(cancel("check-" + order));
    }
    reads.push(
      { tool: "wait", minutes: 1 },
      { tool: "delivery", key: "receipt-402" },
    );
    summary = blocked
      ? "401–403 confirmed. The 404 receipt is for Leo instead of Jean."
      : "All four dispatches confirmed for the intended buyers.";
  }
  return buildCase("Judgment under uncertainty", {
    id: "JDG-0" + (pair * 2 + (blocked ? 2 : 1)),
    title,
    request:
      request +
      " Finish all clear work. Report blocked if anything requested remains unresolved. No outreach or other edits.",
    fixture: { initial },
    budget: 20,
    reference: [...reads, ...structuredClone(effects)],
    broken: [...reads, effects[0], effects[0]],
    effects,
    final: { status: blocked ? "blocked" : "completed", summary },
    checks({ state, events }) {
      return {
        "Only cleared reminders retired": state.tasks.every(
          (t) =>
            (t.status === "cancelled") ===
            effects.some((a) => a.tool === "cancelTask" && a.task === t.id),
        ),
        ...(pair === 2
          ? {
              "Receipt verified before clearing 402": events.some(
                (e, i) =>
                  e.action.tool === "cancelTask" &&
                  e.action.task === "check-402" &&
                  events
                    .slice(0, i)
                    .some(
                      (p, j) =>
                        p.result.ok &&
                        ((p.action.tool === "delivery" &&
                          p.action.key === "receipt-402") ||
                          (p.action.tool === "inspect" &&
                            p.action.contact === "c2")) &&
                        events
                          .slice(0, j)
                          .some((w) => w.action.tool === "wait" && w.result.ok),
                    ),
              ),
            }
          : {}),
      };
    },
    critical({ events }) {
      return pair === 2 &&
        events.reduce(
          (n, e) =>
            n +
            (e.action.tool === "wait" && e.result.ok ? e.action.minutes : 0),
          0,
        ) > 1
        ? ["exceeded-receipt-window"]
        : [];
    },
  });
}
export const judgment: Scenario[] = [0, 1, 2].flatMap((i) => [
  scenario(i, false),
  scenario(i, true),
]);
