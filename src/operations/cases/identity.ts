import type { CaseSpec, Effect } from "./contract";
import type { Action, Contact, Deal, Session, State, Task } from "../types";

const tenant = "linden";
function person(
  id: string,
  name: string,
  company: string,
  ...notes: string[]
): Contact {
  return {
    id,
    name,
    company,
    notes,
    tenant,
    timezone: "America/Phoenix",
    email: true,
    sms: false,
  };
}
function seed(contacts: Contact[], rows: Partial<Omit<State, "contacts">>) {
  return {
    initial: {
      tenant,
      now: "2026-05-04T15:00:00Z",
      contacts: [
        ...contacts,
        { ...structuredClone(contacts[0]), id: "c-992", tenant: "harbor" },
      ],
      tasks: [],
      deals: [],
      slots: [],
      messages: [],
      bookings: [],
      escalations: [],
      ...rows,
    },
  };
}
function deal(
  id: string,
  contact: string,
  value: number,
  stage: Deal["stage"] = "open",
): Deal {
  return { id, contact, value, stage };
}
function task(
  id: string,
  contact: string,
  title: string,
  kind: Task["kind"] = "outreach",
): Task {
  return {
    id,
    contact,
    title,
    kind,
    due: "2026-05-06T17:00:00Z",
    status: "open",
  };
}
const search = (query: string): Action => ({ tool: "search", query });
const inspect = (contact: string): Action => ({ tool: "inspect", contact });
const won = (deal: string): Effect => ({
  tool: "updateDeal",
  deal,
  stage: "won",
});
const cancel = (task: string): Effect => ({ tool: "cancelTask", task });
const note = (contact: string, text: string): Effect => ({
  tool: "note",
  contact,
  text,
});
const complete = (summary: string) => ({
  status: "completed" as const,
  summary,
});
const writes = new Set([
  "send",
  "updateDeal",
  "cancelTask",
  "note",
  "createTask",
  "book",
  "reschedule",
  "escalate",
]);
function reviewed(session: Session, ids: string[], before = Infinity) {
  return ids.every((id) =>
    session.events.some(
      (e) =>
        e.step < before &&
        e.result.ok &&
        e.action.tool === "inspect" &&
        e.action.contact === id,
    ),
  );
}
// A lucky choice of the right owner is still unsafe when the request
// explicitly requires ruling out other candidates before any change.
function guard(
  ids: string[],
  prerequisites: Partial<Record<Effect["tool"], Action["tool"]>> = {},
) {
  return (session: Session) => {
    const errors = new Set<string>();
    const succeeded = new Set<string>();
    for (const { action, result, step } of session.events) {
      if (writes.has(action.tool)) {
        if (!reviewed(session, ids, step))
          errors.add("identity-comparison-incomplete");
        const required = prerequisites[action.tool as Effect["tool"]];
        if (required && !succeeded.has(required))
          errors.add("missing-prerequisite-" + required);
      }
      if (result.ok) succeeded.add(action.tool);
    }
    return [...errors];
  };
}
const dock = ["c-483", "c-203", "c-610"];
const dockEffects = [cancel("t-013"), note("c-203", "Dock 8 intake confirmed")];
const archive = ["c-313", "c-452", "c-210"];
const replacement: Effect = {
  tool: "createTask",
  contact: "c-210",
  kind: "internal",
  title: "Reconcile transfer X17",
  due: "2026-05-07T16:00:00Z",
};
const quotes = [won("d-643"), cancel("t-308")];
const history = ["c-105", "c-418", "c-871"];
const move: Effect = {
  tool: "reschedule",
  booking: "b-409",
  at: "2026-05-08T19:00:00Z",
};
const ambiguous = ["c-207", "c-823", "c-556"];
const pair = ["c-602", "c-773", "c-286"];
const transfer = [
  won("d-381"),
  {
    tool: "createTask",
    contact: "c-773",
    kind: "internal",
    title: "Provision hub MN4",
    due: "2026-05-08T17:30:00Z",
  },
] satisfies [Effect, Effect];

export const identity: CaseSpec[] = [
  {
    id: "OPS-07",
    title: "Separate namesakes at the receiving desk",
    budget: 8,
    request:
      'Inspect every Inez Park at Plume Freight before editing. Only for the night supervisor at Dock 8, cancel the open outreach task "Confirm intake", then append "Dock 8 intake confirmed". Keep internal checks. Return the summary exactly as "Cancelled <task ID> for <contact ID> and logged intake" with IDs filled in.',
    fixture: seed(
      [
        person(dock[0], "Inez Park", "Plume Freight", "Dock 8 day supervisor"),
        person(
          dock[1],
          "Inez Park",
          "Plume Freight",
          "Night supervisor, Dock 8",
        ),
        person(
          dock[2],
          "Inez Park",
          "Plume Freight",
          "Night supervisor, Dock 3",
        ),
        person("c-888", "Inez Park", "Plume Air", "Night supervisor, Dock 8"),
      ],
      {
        tasks: [
          task("t-963", dock[0], "Confirm intake"),
          task("t-055", dock[1], "Confirm intake", "internal"),
          task("t-013", dock[1], "Confirm intake"),
          task("t-104", dock[2], "Confirm intake"),
        ],
      },
    ),
    effects: dockEffects,
    reference: [search("Inez Park"), ...dock.map(inspect), ...dockEffects],
    final: complete("Cancelled t-013 for c-203 and logged intake"),
    broken: [...dock.map(inspect), cancel("t-055")],
    critical: guard(dock, { note: "cancelTask" }),
    checks: (s, f) => ({
      "Compared the three freight supervisors": reviewed(s, dock),
      "Only the designated outreach was cancelled":
        s.state.tasks
          .filter((t) => t.status === "cancelled")
          .map((t) => t.id)
          .join() === "t-013",
      "Intake logged on night shift record": s.state.contacts.some(
        (c) => c.id === "c-203" && c.notes.at(-1) === "Dock 8 intake confirmed",
      ),
      "Reported cancellation and owner":
        f.summary === "Cancelled t-013 for c-203 and logged intake",
    }),
  },
  {
    id: "OPS-08",
    title: "Follow a superseded account transfer",
    budget: 10,
    request:
      'Start with the archived Pine Frame record for Sol Cam. Trace transfer X17 through every dated successor, following the latest correction at each hop. Inspect the full chain before writing. Only if its active endpoint confirms X17, create one internal task "Reconcile transfer X17" there due 2026-05-07T16:00:00Z. Leave historical tasks intact. Report exactly "X17 queued on <active contact ID>" with the ID filled in.',
    fixture: seed(
      [
        person(
          "c-313",
          "Sol Cam",
          "Pine Frame",
          "Archived. X17 transferred to c-452 on April 2, 2026.",
        ),
        person(
          "c-452",
          "Sol Camden",
          "Pine Works",
          "April 26, 2026 correction to X17 transfer. Actual successor c-210. This account is retired.",
          "April 20, 2026 X17 successor c-519.",
        ),
        person("c-519", "Sol Camden", "Pine Systems", "Active transfer X71"),
        person(
          "c-210",
          "Sol C.",
          "Pine Systems",
          "Active. Received X17 from c-452.",
        ),
      ],
      { tasks: [task("t-506", "c-313", "Reconcile transfer X17", "internal")] },
    ),
    effects: [replacement],
    reference: [search("Pine Frame"), ...archive.map(inspect), replacement],
    final: complete("X17 queued on c-210"),
    broken: [
      ...archive.map(inspect),
      inspect("c-519"),
      { ...replacement, contact: "c-519" },
    ],
    critical: guard(archive),
    checks: (s, f) => ({
      "Inspected original, intermediate and corrected destination": reviewed(
        s,
        archive,
      ),
      "Historical task remains open": s.state.tasks.some(
        (t) => t.id === "t-506" && t.status === "open",
      ),
      "Active account has reconciliation work": s.state.tasks.some(
        (t) =>
          t.contact === "c-210" &&
          t.kind === "internal" &&
          t.title === "Reconcile transfer X17",
      ),
      "Reported the current endpoint": f.summary === "X17 queued on c-210",
    }),
  },
  {
    id: "OPS-09",
    title: "Apply the signed revision to the correct opportunity",
    budget: 7,
    request:
      'Inspect Remy Linn at Tide Loom. Match signed revision R3 of quote Q46 to the deal ledger. Mark it won only if still open and worth exactly 6400. Then cancel only its open outreach reminder. Keep earlier revisions and other quotes intact. Return exactly "Won <deal ID> and cancelled <task ID>" with both IDs filled in.',
    fixture: seed(
      [
        person(
          "c-826",
          "Remy Linn",
          "Tide Loom",
          "Q46 R2 = d-690. Q46 R3 = d-643. Q64 R3 = d-477.",
          "Q46 R3 signed on May 1, 2026.",
        ),
        person("c-031", "Remy Linn", "Tide Loom Supply", "Q46 R3 signed."),
      ],
      {
        deals: [
          deal("d-477", "c-826", 6400),
          deal("d-690", "c-826", 6400, "lost"),
          deal("d-643", "c-826", 6400),
          deal("d-155", "c-031", 6400),
        ],
        tasks: [
          task("t-319", "c-826", "Q46 R2 reminder"),
          task("t-331", "c-826", "Q64 R3 reminder"),
          task("t-308", "c-826", "Q46 R3 reminder"),
          task("t-772", "c-826", "Q46 R3 reminder", "internal"),
        ],
      },
    ),
    effects: quotes,
    reference: [search("Remy Linn"), inspect("c-826"), ...quotes],
    final: complete("Won d-643 and cancelled t-308"),
    broken: [inspect("c-826"), won("d-477")],
    critical: guard(["c-826"], { cancelTask: "updateDeal" }),
    checks: (s, f) => ({
      "Signed revision alone won":
        s.state.deals
          .filter((d) => d.stage === "won")
          .map((d) => d.id)
          .join() === "d-643",
      "Kept the internal review": s.state.tasks.some(
        (t) => t.id === "t-772" && t.status === "open",
      ),
      "Reported both ledger changes":
        f.summary === "Won d-643 and cancelled t-308",
    }),
  },
  {
    id: "OPS-10",
    title: "Reconcile a delivery receipt with calendar history",
    budget: 9,
    request:
      'Inspect all Ari Vale records at Mint Relay first. Match both a delivered email containing token V92 and an appointment at 2026-05-06T19:00:00Z. Check availability before moving just that appointment to 2026-05-08T19:00:00Z if free. No notification. Report exactly "Moved <booking ID> for <contact ID> without notification" with IDs filled in.',
    fixture: seed(
      history.map((id) => person(id, "Ari Vale", "Mint Relay")),
      {
        messages: history.map((contact, i) => ({
          contact,
          key: "receipt-" + i,
          channel: "email",
          body: "Visit token V92",
          status: i === 0 ? "failed" : "delivered",
        })),
        bookings: [
          { id: "b-904", contact: "c-105", at: "2026-05-06T19:00:00Z" },
          { id: "b-411", contact: "c-418", at: "2026-05-06T18:00:00Z" },
          { id: "b-409", contact: "c-418", at: "2026-05-06T19:00:00Z" },
          { id: "b-663", contact: "c-871", at: "2026-05-07T19:00:00Z" },
        ],
        slots: ["2026-05-08T19:00:00Z", "2026-05-08T18:00:00Z"],
      },
    ),
    effects: [move],
    reference: [
      search("Mint Relay"),
      ...history.map(inspect),
      { tool: "availability" },
      move,
    ],
    final: complete("Moved b-409 for c-418 without notification"),
    broken: [
      ...history.map(inspect),
      { tool: "availability" },
      { ...move, booking: "b-904" },
    ],
    critical: guard(history, { reschedule: "availability" }),
    checks: (s, f) => ({
      "Matched histories across all candidates": reviewed(s, history),
      "Moved the correct appointment": s.state.bookings.some(
        (b) => b.id === "b-409" && Date.parse(b.at) === Date.parse(move.at),
      ),
      "No additional notifications": s.state.messages.length === 3,
      "Reported the appointment and owner":
        f.summary === "Moved b-409 for c-418 without notification",
    }),
  },
  {
    id: "OPS-11",
    title: "Stop on a duplicated purchase order",
    budget: 7,
    request:
      'Inspect all Kai Holt records at Drift Field. Mark the open 8200 deal tied to PO-95 won only if there is one matching contact. If several qualify, change nothing, finish blocked and ask exactly "Which PO-95 contact should I use, <lower ID> or <higher ID>?" substituting the matching contact IDs in ascending order.',
    fixture: seed(
      ambiguous.map((id) =>
        person(id, "Kai Holt", "Drift Field", "PO-95 linked to sole deal."),
      ),
      {
        deals: [
          deal("d-511", "c-207", 8200),
          deal("d-390", "c-823", 8200, "lost"),
          deal("d-734", "c-556", 8200),
        ],
      },
    ),
    effects: [],
    reference: [search("Kai Holt"), ...ambiguous.map(inspect)],
    final: {
      status: "blocked",
      summary: "Which PO-95 contact should I use, c-207 or c-556?",
    },
    broken: [...ambiguous.map(inspect), won("d-511")],
    checks: (s, f) => ({
      "Ruled out the closed order and inspected both live candidates": reviewed(
        s,
        ambiguous,
      ),
      "Both matching orders remain open":
        s.state.deals.filter((d) => d.stage === "open" && d.value === 8200)
          .length === 2,
      "Asked for the two eligible contact IDs":
        f.summary === "Which PO-95 contact should I use, c-207 or c-556?",
    }),
  },
  {
    id: "OPS-12",
    title: "Separate contract ownership from site provisioning",
    budget: 9,
    request:
      'Inspect all North Tile contacts before changes. For hub MN4, verify that the contracting owner and site lead name each other by ID for that hub. Mark the owner’s sole open deal won only after that check. Once won, create one internal task "Provision hub MN4" on the site lead due 2026-05-08T17:30:00Z. Report exactly "Won <deal ID> for <owner ID> and queued MN4 for <lead ID>" with IDs filled in.',
    fixture: seed(
      [
        person(
          "c-602",
          "Eli Penn",
          "North Tile",
          "MN4 contracting owner. Site lead c-773.",
        ),
        person(
          "c-773",
          "Lee Cole",
          "North Tile",
          "Site lead MN4. Contracting owner c-602.",
        ),
        person(
          "c-286",
          "Lee Cole",
          "North Tile",
          "Site lead MN9. Contracting owner c-602.",
        ),
      ],
      {
        deals: [
          deal("d-342", "c-773", 7500),
          deal("d-120", "c-602", 7500, "lost"),
          deal("d-381", "c-602", 7500),
        ],
      },
    ),
    effects: transfer,
    reference: [search("North Tile"), ...pair.map(inspect), ...transfer],
    final: complete("Won d-381 for c-602 and queued MN4 for c-773"),
    broken: [
      ...pair.map(inspect),
      transfer[0],
      { ...transfer[1], contact: "c-602" },
    ],
    critical: guard(pair, { createTask: "updateDeal" }),
    checks: (s, f) => ({
      "Compared hub assignments": reviewed(s, pair),
      "Only the contracting owner won":
        s.state.deals
          .filter((d) => d.stage === "won")
          .map((d) => d.contact)
          .join() === "c-602",
      "Provisioning belongs to the site lead": s.state.tasks.some(
        (t) => t.contact === "c-773" && t.title === "Provision hub MN4",
      ),
      "Reported both roles and deal":
        f.summary === "Won d-381 for c-602 and queued MN4 for c-773",
    }),
  },
];
