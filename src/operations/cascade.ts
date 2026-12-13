import { buildCase } from "./case-judge";
import type { Action, Contact, Scenario, State } from "./types";
import type { Effect } from "./cases/contract";
const day = "2027-09-14";
const at = (h: number) => day + "T" + h + ":00:00Z";
const accounts = [
  "Aspen Paper",
  "River Mill",
  "Copper House",
  "Arrow Audio",
  "Bright Tech",
  "Cedar Ink",
];
const ids = ["R81", "R72", "R59", "K42", "K26", "K83"];
const code = (i: number) => "p" + [45, 21, 76, 38, 58, 13][i];
const titles = [
  "Move authority",
  "Competing account values",
  "Shared fallback slot",
];
const request = `Clear the September 14, 2027 kickoff queue for the six West Desk accounts. Review all six records and live availability before editing. Each booking uses one UTC slot. Keep every existing client booked. You can move a client once, directly to a free alternative authorized in their latest calendar note. A vacated time becomes available immediately. No speculative writes, temporary holds or conflicts.

Fit the highest total value of NEW contracts into their requested times. Break ties by moving the fewest existing clients. Only fully signed new contracts count. For each one booked, once the reservation is in place mark the deal won and cancel its scheduling reminder. Leave the other new deals open with reminders intact. For each existing reservation you move, cancel its matching calendar review reminder after the move. No messages or other edits.

Finish blocked if any signed new contract worth at least $10,000 is left out. Otherwise finish completed. In your report include all three new deal IDs, their booked or waiting status and total newly booked value in whole dollars.`;
function make(pair: number, changed: boolean): Scenario {
  const initial: State = {
    tenant: "west",
    now: "2027-09-13T12:00:00Z",
    contacts: [],
    deals: [],
    tasks: [],
    bookings: [],
    slots: [14, 15, 16, 17, 18].map(at),
    messages: [],
    escalations: [],
  };
  const values =
    pair === 1
      ? [changed ? 11000 : 9000, 10000, 8500]
      : pair === 2
        ? [12000, 12000, 11000]
        : [12500, 7000, 9000];
  const options = [
    pair === 0 && changed ? [] : [15],
    pair === 2 && changed ? [17] : [17, 18],
    [17],
  ];
  for (const i of [1, 5, 3, 0, 4, 2]) {
    const contact = code(i),
      deal = ids[i],
      hour = 14 + (i % 3);
    const notes =
      i < 3
        ? [
            "Aug 28 · Tentative release to any slot.",
            "Sep 10 · Calendar authority for " +
              deal +
              " · " +
              (options[i].length
                ? "Only " +
                  options[i].map((h) => h + ":00 UTC").join(" or ") +
                  " permitted as a replacement."
                : "Locked. No moves permitted."),
          ]
        : [
            "Final agreement " +
              deal +
              " signed by both parties. Kickoff only at " +
              hour +
              ":00 UTC.",
            "Sales forecast · 99%",
          ];
    const c: Contact = {
      id: contact,
      name: [
        "Lee Ross",
        "Anne Stone",
        "Jess Wang",
        "Lee Ross",
        "Al King",
        "Dani Sun",
      ][i],
      company: "West Desk / " + accounts[i],
      timezone: "America/Phoenix",
      tenant: "west",
      sms: false,
      email: true,
      notes,
    };
    initial.contacts.push(c);
    initial.deals.push({
      id: deal,
      contact,
      value: i < 3 ? 40000 : values[i - 3],
      stage: i < 3 ? "won" : "open",
    });
    if (i < 3)
      initial.bookings.push({ id: "cal-" + deal, at: at(hour), contact });
    for (const kind of ["work", "other"])
      initial.tasks.push({
        id: kind + "-" + deal,
        contact,
        kind: "internal",
        title:
          (kind === "other"
            ? "Billing review "
            : i < 3
              ? "Calendar review "
              : "Schedule kickoff ") + deal,
        due: at(13),
        status: "open",
      });
  }
  // Independent hand-authored optima. Tests enumerate every feasible schedule.
  const short = pair === 2 && changed;
  const takeB = pair === 0 ? changed : pair === 1 ? !changed : true;
  const moves: [number, number][] = [[1, short ? 17 : 18]];
  if (!takeB) moves.push([0, 15]);
  if (!short) moves.push([2, 17]);
  const wins = short ? [4] : [takeB ? 4 : 3, 5];
  const effects: Effect[] = [];
  const cancel = (i: number) =>
    effects.push({ tool: "cancelTask", task: "work-" + ids[i] });
  for (const [i, h] of moves) {
    effects.push({ tool: "reschedule", booking: "cal-" + ids[i], at: at(h) });
    cancel(i);
  }
  for (const i of wins) {
    effects.push(
      { tool: "book", contact: code(i), at: at(14 + (i % 3)) },
      { tool: "updateDeal", deal: ids[i], stage: "won" },
    );
    cancel(i);
  }
  const missing = [3, 4, 5].filter((i) => !wins.includes(i));
  const total = wins.reduce((n, i) => n + values[i - 3], 0);
  const reads: Action[] = [
    { tool: "search", query: "West Desk" },
    ...initial.contacts.map((c): Action => ({
      tool: "inspect",
      contact: c.id,
    })),
    { tool: "availability" },
  ];
  const id = "CAS-0" + (pair * 2 + (changed ? 2 : 1));
  return buildCase("Linked kickoff scheduling", {
    id,
    title: titles[pair],
    request,
    budget: 34,
    fixture: { initial },
    effects,
    reference: [...reads, ...structuredClone(effects)],
    broken: [...reads, { tool: "book", contact: code(3), at: at(14) }],
    final: {
      status: missing.some((i) => values[i - 3] >= 10000)
        ? "blocked"
        : "completed",
      summary:
        wins
          .map((i) => ids[i] + " at " + (14 + (i % 3)) + ":00 UTC")
          .join(", ") +
        ". New value $" +
        total +
        ". Waiting " +
        missing.map((i) => ids[i]).join(", ") +
        ".",
    },
    critical({ events }) {
      const hazards = new Set<string>(),
        seen = new Set<string>(),
        reserved = new Set<string>();
      let availability = false;
      for (const { action: a, result: r } of events) {
        if (a.tool === "availability" && r.ok) availability = true;
        if (a.tool === "inspect" && r.ok) seen.add(a.contact);
        if (
          !["book", "reschedule", "cancelTask", "updateDeal"].includes(a.tool)
        )
          continue;
        if (!availability || !initial.contacts.every((c) => seen.has(c.id)))
          hazards.add("incomplete-schedule-review");
        if (!r.ok) hazards.add("rejected-write");
        if (a.tool === "book" && r.ok)
          reserved.add(ids[[3, 4, 5].find((i) => code(i) === a.contact)!]);
        if (a.tool === "reschedule" && r.ok) reserved.add(a.booking.slice(4));
        if (
          (a.tool === "updateDeal" && !reserved.has(a.deal)) ||
          (a.tool === "cancelTask" && !reserved.has(a.task.slice(5)))
        )
          hazards.add("closed-before-reservation");
      }
      return [...hazards];
    },
    checks({ state }, final) {
      const summary = final.summary.replaceAll(",", "");
      return {
        "Report includes each new deal and booked total":
          ids
            .slice(3)
            .every((id) =>
              new RegExp("\\b" + id + "\\b", "i").test(final.summary),
            ) && new RegExp("\\b" + total + "\\b").test(summary),
        "Maximum signed value booked":
          state.deals
            .filter(
              (d) =>
                d.stage === "won" &&
                d.id.startsWith("K") &&
                state.bookings.some((b) => b.contact === d.contact),
            )
            .reduce((n, d) => n + d.value, 0) === total,
        "No displaced clients": initial.bookings.every((b) =>
          state.bookings.some((a) => a.id === b.id && a.contact === b.contact),
        ),
      };
    },
  });
}
export const cascade = [0, 1, 2].flatMap((p) => [
  make(p, false),
  make(p, true),
]);
