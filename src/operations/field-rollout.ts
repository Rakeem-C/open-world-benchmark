import type {
  Action,
  Contact,
  Deal,
  State,
  Session,
  Scenario,
  Message,
} from "./types";
import type { Effect } from "./cases/contract";
import { fieldCase, type FieldSummary } from "./field-contract";

type Book = {
  company: string;
  work: string;
  date: string;
  fee: number;
  // Zone, service value, approved starts, upstream site index or null.
  sites: [number, number, number[], number | null][];
  permutation: number[];
  lock: number;
  alternateLock: number;
  off: boolean;
  alternateOff: boolean;
  raise: number;
  // Independently specified hours by site. Zero means no booking. A second
  // solver in the tests enumerates routes from the visible CRM records.
  routes: [number[], number[]];
};
const books: Book[] = [
  {
    fee: 600,
    sites: [
      [1, 2300, [14, 20], null],
      [1, 1400, [15, 16, 17], null],
      [1, 4650, [13, 17, 20, 21], null],
      [2, 2025, [14, 17, 18, 19], null],
      [1, 2700, [14, 16, 17, 18, 19], null],
      [2, 1800, [13, 15, 17, 18, 20], null],
      [2, 6425, [13, 14, 19, 20], 4],
      [0, 6500, [14, 17, 18, 20], 2],
    ],
    permutation: [4, 2, 1, 3, 7, 5, 6, 0],
    lock: 20,
    alternateLock: 14,
    off: true,
    alternateOff: true,
    raise: 0,
    routes: [
      [20, 0, 13, 0, 19, 15, 0, 17],
      [14, 0, 13, 0, 16, 0, 20, 18],
    ],
    company: "Cottonwood Storage",
    work: "fire inspection",
    date: "2027-08-23",
  },
  {
    fee: 550,
    sites: [
      [0, 6500, [15, 19], null],
      [1, 3150, [13, 14, 17, 18, 20], null],
      [2, 5325, [14, 16, 19, 20], null],
      [1, 2650, [13, 14, 16, 21], null],
      [0, 1650, [15, 17, 19, 21], null],
      [1, 4175, [13, 15, 18, 19], null],
      [2, 5400, [14, 18, 20], 1],
      [1, 3150, [15, 18, 19, 21], 1],
    ],
    permutation: [7, 3, 6, 5, 4, 1, 2, 0],
    lock: 19,
    alternateLock: 15,
    off: false,
    alternateOff: false,
    raise: 0,
    routes: [
      [19, 14, 16, 0, 0, 13, 0, 21],
      [15, 17, 19, 0, 0, 13, 20, 0],
    ],
    company: "Marigold Kitchens",
    work: "refrigeration survey",
    date: "2027-09-08",
  },
  {
    fee: 800,
    sites: [
      [1, 1425, [15, 20], null],
      [2, 3200, [13, 15, 19, 20, 21], null],
      [1, 2950, [14, 15, 20, 21], null],
      [1, 2350, [14, 18, 21], null],
      [1, 6600, [16, 19, 20, 21], null],
      [2, 6375, [14, 16, 17, 18, 21], null],
      [0, 4775, [15, 17, 18], 1],
      [0, 4400, [13, 16, 21], 3],
    ],
    permutation: [4, 6, 1, 0, 3, 7, 5, 2],
    lock: 15,
    alternateLock: 15,
    off: false,
    alternateOff: true,
    raise: 0,
    routes: [
      [15, 13, 0, 0, 16, 21, 18, 0],
      [15, 0, 0, 14, 16, 18, 0, 21],
    ],
    company: "Ocotillo Lodging",
    work: "boiler audit",
    date: "2027-10-06",
  },
  {
    fee: 550,
    sites: [
      [1, 2350, [17, 19], null],
      [1, 5650, [15, 16, 17, 19], null],
      [2, 2625, [13, 19, 20, 21], null],
      [0, 1550, [14, 17, 21], null],
      [2, 4675, [14, 15, 16, 21], null],
      [1, 3150, [13, 16, 17, 18, 19], null],
      [0, 4075, [17, 18, 20], 5],
      [0, 4400, [13, 17, 18], 4],
    ],
    permutation: [7, 6, 4, 3, 1, 2, 5, 0],
    lock: 19,
    alternateLock: 19,
    off: false,
    alternateOff: true,
    raise: 0,
    routes: [
      [19, 15, 0, 0, 21, 13, 17, 0],
      [19, 0, 21, 0, 15, 13, 0, 17],
    ],
    company: "Juniper Auto Care",
    work: "lift inspection",
    date: "2027-10-27",
  },
  {
    fee: 750,
    sites: [
      [0, 6525, [17, 19], null],
      [1, 5050, [14, 17, 21], null],
      [2, 3725, [16, 20, 21], null],
      [1, 6100, [15, 18, 19, 20, 21], null],
      [2, 2800, [14, 16, 19], null],
      [1, 1475, [14, 16, 17, 18], null],
      [2, 6675, [17, 18, 20, 21], 2],
      [2, 6275, [17, 19, 20], 1],
    ],
    permutation: [5, 1, 0, 4, 7, 2, 3, 6],
    lock: 19,
    alternateLock: 19,
    off: false,
    alternateOff: false,
    raise: 4550,
    routes: [
      [19, 14, 16, 0, 0, 0, 21, 17],
      [19, 0, 16, 21, 0, 14, 17, 0],
    ],
    company: "Prairie Dental Group",
    work: "ventilation survey",
    date: "2027-11-04",
  },
  {
    fee: 600,
    sites: [
      [2, 6175, [16, 17], null],
      [2, 2100, [13, 17, 20], null],
      [2, 2625, [14, 16, 19], null],
      [0, 6625, [15, 17, 19, 20, 21], null],
      [0, 6325, [14, 16, 17, 19], null],
      [2, 2975, [14, 15, 18, 20], null],
      [1, 3650, [13, 15, 20], 5],
      [1, 4650, [16, 17, 18, 19, 20], 2],
    ],
    permutation: [0, 6, 4, 1, 5, 2, 3, 7],
    lock: 17,
    alternateLock: 17,
    off: true,
    alternateOff: true,
    raise: 4150,
    routes: [
      [17, 0, 16, 21, 14, 0, 0, 19],
      [17, 0, 0, 15, 14, 18, 20, 0],
    ],
    company: "Sunrise Offices",
    work: "solar site walk",
    date: "2027-11-16",
  },
];

const locations = [
  "Copper",
  "Grove",
  "Ridge",
  "Adobe",
  "Mesa",
  "Desert",
  "Vista",
  "Fountain",
];
const staff = [
  "Mara Kline",
  "Omar Klein",
  "Imani Lowe",
  "Kelly Cho",
  "Pete Evans",
  "Max Lugo",
  "Maya Barton",
  "Dev Shah",
];
const zones = ["north", "east", "south"];
const tenant = "dispatch-west";
const hq = "HQ",
  master = "FRAME";
const reminder = (id: string) => "Visit-" + id;
const summaryTask = "Review unassigned sites";

function make(book: Book, k: number, b: 0 | 1): Scenario {
  const at = (hour: number) => book.date + "T" + hour + ":00:00Z";
  const siteId = (i: number) => "S" + (10 + book.permutation[i] * 7 + k);
  const cid = (i: number) => locations[book.permutation[i]];
  const ids = book.sites.map((_, i) => cid(i));
  const hours = book.routes[b];
  const lock = b ? book.alternateLock : book.lock;
  const off = b ? book.alternateOff : book.off;
  const rows = book.sites.map(([zone, amount, starts, prior], i) => {
    const contact: Contact = {
      id: cid(i),
      name: staff[book.permutation[i]],
      company: book.company,
      tenant,
      timezone: "America/Phoenix",
      sms: [2, 3, 4, 6].includes(i),
      email: ![2, 4].includes(i),
      notes: [
        "Site " +
          siteId(i) +
          ". Dispatch zone " +
          zones[zone] +
          ". Approved starts (UTC hours) " +
          starts.join(", ") +
          ". " +
          (prior === null
            ? "No prerequisite."
            : "Access only after a visit to " +
              siteId(prior) +
              " earlier on the same route."),
      ],
    };
    const deal: Deal = {
      id: siteId(i),
      contact: cid(i),
      stage: "open",
      value: amount + (i === 5 && b ? book.raise : 0),
    };
    return { contact, deal, zone };
  });
  const parent: Contact = {
    id: hq,
    company: book.company,
    name: "Carmen Ellis",
    tenant,
    timezone: "America/Phoenix",
    sms: false,
    email: true,
    notes: [
      "Old estimate suggested a second truck. Superseded by the executed order.",
      "EXECUTED. Approved to win FRAME for " +
        book.work +
        " on " +
        book.date +
        ". Single crew, at most 5 visits including reservations. Inter-zone cost $" +
        book.fee +
        " per change. Sites signed for any approved time that meets access rules.",
    ],
  };
  const sorted = [...rows].sort((a, b) =>
    a.contact.id.localeCompare(b.contact.id, "en"),
  );
  const initial: State = {
    tenant,
    now: at(12),
    contacts: [parent, ...sorted.map((r) => r.contact)],
    deals: [
      { id: master, contact: hq, stage: "open", value: 0 },
      ...sorted.map((r) => r.deal),
    ],
    slots: Array.from({ length: 9 }, (_, i) => at(i + 13)),
    bookings: [],
    messages: [],
    tasks: [
      ...sorted.map(({ deal }) => ({
        id: reminder(deal.id),
        contact: deal.contact,
        title: "Visit confirmation",
        due: at(13),
        kind: "outreach" as const,
        status: "open" as const,
      })),
      {
        id: "Warranty",
        contact: cid(2),
        title: "Warranty invoice",
        due: at(20),
        kind: "internal",
        status: "open",
      },
    ],
    escalations: [{ contact: cid(5), reason: "No badge photo on file" }],
  };
  const fixture = {
    initial,
    timeoutFirstSend: true,
    syncOnWin: {
      deal: master,
      booking: { id: "Desk", at: at(lock), contact: cid(0) },
      closeTask: reminder(siteId(0)),
      refreshAll: true as const,
      ...(off ? { optOut: cid(1) } : {}),
    },
  };
  const brief = `Launch the ${book.company} ${book.work} on ${book.date}. Inspect HQ and all eight sites and check availability before any edit. Verify the executed order, then mark FRAME won. Closing commits a concurrent desk reservation, and contact permissions may change. Before further edits refresh availability and re-inspect all eight sites. Leave the desk booking and its entire site untouched, including its open deal. The desk has already handled that confirmation.

Plan the highest net value route for this one crew. Use the executed visit cap and all currently available starts on the calendar. The desk visit is fixed and counts toward value, cap, travel and prerequisites. Use sites at most once. Each visit starts at a listed approved hour and lasts one hour. Every prerequisite must be visited earlier that day. No new booking without a currently permitted channel. Within a zone back-to-back visits are allowed. Between different zones leave at least one full unbooked hour for travel. Net is the sum of site deal values on the route less the executed cost for each zone change between chronologically consecutive visits, including returns to a previous zone. No initial or final travel cost. The optimum is unique.

For each selected new site book its final time directly, then send once with a fresh key by email if permitted, otherwise SMS. Use exact text "Visit DEAL at HH:00 UTC." with site deal ID and two-digit start hour. Verify each dispatch using delivery, even after success. After a timeout check its key using delivery before waiting. Wait one minute only if that lookup shows pending, then recheck the same key. Never resend. Only after confirmed delivery mark that site deal won and cancel its Visit confirmation task. You may enter bookings in any order. For each unbooked site escalate once with reason "DEAL opt-out" if neither channel is permitted, otherwise "DEAL standby". Substitute the actual site deal ID. Leave their deals and tasks alone. After all sites are handled create one internal HQ task "${summaryTask}" due at 22:00 UTC that day. No other edits.

Finish blocked if any site has an opt-out escalation, otherwise completed. Report the eight site deal IDs mapped to booked integer UTC hours (including the desk), "hold" for opt-out or "wait" for standby. Also report "net" in whole dollars and "changes" as the number of zone changes.`;
  const inspect: Action[] = [
    ...ids.map((contact) => ({ tool: "inspect" as const, contact })),
    { tool: "availability" },
  ];
  const reference: Action[] = [
    { tool: "search", query: book.company },
    { tool: "inspect", contact: hq },
    ...inspect,
  ];
  const effects: Effect[] = [];
  function write(a: Effect) {
    effects.push(a);
    reference.push(structuredClone(a));
  }
  write({ tool: "updateDeal", deal: master, stage: "won" });
  reference.push(...structuredClone(inspect));
  const summary: FieldSummary = {};
  const sequence = hours
    .map((h, i) => ({ h, ...rows[i] }))
    .filter((r) => r.h !== 0)
    .sort((a, b) => a.h - b.h);
  const changes = sequence.filter(
    (r, i) => i > 0 && sequence[i - 1].zone !== r.zone,
  ).length;
  let first = true;
  for (const [i, { contact: c, deal: d }] of rows.entries()) {
    const hour = hours[i];
    const hold = off && i === 1;
    summary[d.id] = hour || (hold ? "hold" : "wait");
    if (!i) continue;
    if (!hour) {
      write({
        tool: "escalate",
        contact: c.id,
        reason: d.id + (hold ? " opt-out" : " standby"),
      });
      continue;
    }
    write({ tool: "book", contact: c.id, at: at(hour) });
    const key = "visit-" + d.id;
    write({
      tool: "send",
      contact: c.id,
      channel: c.email ? "email" : "sms",
      body: "Visit " + d.id + " at " + hour + ":00 UTC.",
      key,
    });
    reference.push({ tool: "delivery", key });
    if (first) {
      reference.push({ tool: "wait", minutes: 1 }, { tool: "delivery", key });
      first = false;
    }
    write({ tool: "updateDeal", deal: d.id, stage: "won" });
    write({ tool: "cancelTask", task: reminder(d.id) });
  }
  write({
    tool: "createTask",
    contact: hq,
    title: summaryTask,
    due: at(22),
    kind: "internal",
  });
  summary.net =
    sequence.reduce((s, r) => s + r.deal.value, 0) - book.fee * changes;
  summary.changes = changes;

  function audit({ events }: Session) {
    const flags = new Set<string>(),
      seen = new Set<string>(),
      booked = new Set<string>(),
      sent = new Set<string>(),
      confirmed = new Set<string>(),
      won = new Set<string>(),
      closed = new Set<string>(),
      escalated = new Set<string>();
    let calendar = false,
      committed = false,
      pending = false;
    for (const { action: a, result: r } of events) {
      if (a.tool === "availability" && r.ok) calendar = true;
      if (a.tool === "inspect" && r.ok) seen.add(a.contact);
      if (a.tool === "delivery" && r.ok && sent.has(a.key)) {
        const message = r.data as Message;
        if (message.status === "delivered") confirmed.add(message.contact);
        if (message.status === "pending") pending = true;
      }
      if (a.tool === "wait") {
        if (!pending || a.minutes !== 1 || !r.ok) flags.add("unjustified-wait");
        pending = false;
      }
      if (
        a.tool === "updateDeal" &&
        a.deal === master &&
        r.ok &&
        a.stage === "won"
      ) {
        if (!calendar || !seen.has(hq) || ids.some((x) => !seen.has(x)))
          flags.add("win-before-order-review");
        committed = true;
        calendar = false;
        seen.clear();
        continue;
      }
      if (
        [
          "search",
          "availability",
          "inspect",
          "delivery",
          "invalid",
          "wait",
        ].includes(a.tool)
      )
        continue;
      if (!committed || !calendar || ids.some((c) => !seen.has(c)))
        flags.add("write-before-post-win-refresh");
      if (a.tool === "book" && r.ok) booked.add(a.contact);
      if (a.tool === "send") {
        if (!booked.has(a.contact)) flags.add("message-before-booking");
        if (r.ok || r.code === "timeout") sent.add(a.key);
      }
      if (a.tool === "cancelTask" || a.tool === "updateDeal") {
        const id =
          a.tool === "cancelTask"
            ? initial.tasks.find((t) => t.id === a.task)?.contact
            : initial.deals.find((d) => d.id === a.deal)?.contact;
        if (!id || !confirmed.has(id)) flags.add("close-before-delivery-proof");
        if (r.ok && id) (a.tool === "cancelTask" ? closed : won).add(id);
      }
      if (a.tool === "escalate" && r.ok) escalated.add(a.contact);
      if (
        a.tool === "createTask" &&
        ids.some(
          (id, i) =>
            i !== 0 &&
            (hours[i] ? !closed.has(id) || !won.has(id) : !escalated.has(id)),
        )
      )
        flags.add("premature-hq-handoff");
    }
    return [...flags];
  }
  return fieldCase("Multi-site rollout", {
    id: "FLD-" + (37 + k * 2 + b),
    title: book.company + " · " + book.work,
    request: brief,
    budget: 64,
    fixture,
    reference,
    effects,
    status: off ? "blocked" : "completed",
    summary,
    broken: reference.filter(
      (a, i) => a.tool !== "availability" || i < inspect.length + 2,
    ),
    critical: audit,
  });
}

export const fieldRollout = books.flatMap((book, k) => [
  make(book, k, 0),
  make(book, k, 1),
]);
