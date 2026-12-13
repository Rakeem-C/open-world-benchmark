import { fieldCase } from "./field-contract";
import type { Effect } from "./cases/contract";
import type {
  Action,
  Channel,
  Fixture,
  Message,
  Scenario,
  Session,
} from "./types";

type Offer = "credit" | "care";
type Terms = Offer | "both" | "signed" | "hold";
type Permission = Channel | "both" | "none";
type Resolution = Message["status"];
type Ledger = [
  payer: string,
  value: number,
  credit: number,
  hours: number,
  terms: Terms,
  permission: Permission,
];
type Book = {
  company: string;
  prefix: string;
  cash: number;
  hours: number;
  rate: number;
  ledger: Ledger[];
  // First three accounts have live offers. The first is already delivered,
  // the next two are checked at minutes one and two, respectively.
  live: [Offer, Offer, Offer];
  minuteOne: Exclude<Resolution, "pending">;
  minuteTwo: Resolution;
  change: {
    row: number;
    fact: Partial<{
      receipt: Resolution;
      permission: Permission;
      payer: string;
      hours: number;
      terms: Terms;
    }>;
  };
  // Authorized new offers by ledger index. The tests independently enumerate
  // feasible plans using only the visible request and CRM + provider data.
  plans: [Plan, Plan];
};
type Plan = { credit: number[]; care: number[] };

const books: Book[] = [
  {
    company: "Saguaro Mechanical",
    prefix: "MX",
    cash: 2550,
    hours: 14,
    rate: 120,
    ledger: [
      ["Lake", 10900, 1350, 5, "both", "none"],
      ["Rio", 5500, 900, 6, "both", "sms"],
      ["Oak", 9300, 1000, 5, "both", "email"],
      ["Birch", 6250, 700, 6, "signed", "both"],
      ["Gray", 5100, 850, 4, "both", "sms"],
      ["Pine", 9550, 1050, 5, "care", "both"],
      ["Rock", 10650, 1150, 5, "both", "both"],
      ["Sage", 5900, 1300, 3, "both", "email"],
      ["Reed", 4600, 800, 7, "both", "sms"],
      ["Reed", 5000, 700, 3, "care", "email"],
      ["Gray", 6300, 850, 4, "both", "email"],
    ],
    live: ["care", "credit", "care"],
    minuteOne: "failed",
    minuteTwo: "delivered",
    change: { row: 2, fact: { receipt: "failed" } },
    plans: [
      { credit: [6, 10], care: [7] },
      { credit: [2, 6], care: [5, 10] },
    ],
  },
  {
    company: "Tallow Water Works",
    prefix: "TW",
    cash: 3150,
    hours: 15,
    rate: 95,
    ledger: [
      ["Lake", 9750, 850, 7, "both", "none"],
      ["Rio", 6900, 950, 6, "both", "email"],
      ["Oak", 10500, 1450, 5, "both", "email"],
      ["Birch", 5050, 800, 4, "signed", "sms"],
      ["Gray", 9200, 1050, 3, "credit", "email"],
      ["Pine", 4250, 700, 7, "care", "sms"],
      ["Rock", 6900, 800, 5, "both", "sms"],
      ["Sage", 6100, 1050, 4, "both", "email"],
      ["Reed", 4350, 850, 4, "credit", "sms"],
      ["Sage", 8350, 1050, 7, "both", "both"],
      ["Oak", 7000, 900, 3, "both", "sms"],
    ],
    live: ["credit", "care", "credit"],
    minuteOne: "delivered",
    minuteTwo: "failed",
    change: { row: 2, fact: { permission: "none" } },
    plans: [
      { credit: [4, 6], care: [2, 7] },
      { credit: [4, 9], care: [6, 10] },
    ],
  },
  {
    company: "Citrine Solar Care",
    prefix: "CS",
    cash: 3200,
    hours: 13,
    rate: 160,
    ledger: [
      ["Lake", 6850, 1200, 6, "both", "none"],
      ["Rio", 8300, 1300, 5, "both", "both"],
      ["Oak", 7250, 850, 5, "both", "email"],
      ["Birch", 6350, 1450, 6, "signed", "email"],
      ["Gray", 10400, 1350, 4, "credit", "email"],
      ["Pine", 4400, 1350, 6, "both", "both"],
      ["Rock", 6450, 750, 3, "care", "sms"],
      ["Sage", 10750, 1500, 6, "both", "email"],
      ["Reed", 4150, 1150, 6, "both", "both"],
      ["Gray", 4150, 1000, 3, "both", "both"],
      ["Sage", 4450, 900, 3, "care", "email"],
    ],
    live: ["credit", "care", "credit"],
    minuteOne: "failed",
    minuteTwo: "pending",
    change: { row: 2, fact: { receipt: "failed" } },
    plans: [
      { credit: [8], care: [6, 7, 9] },
      { credit: [7], care: [1, 2, 6] },
    ],
  },
  {
    company: "Oakline Elevators",
    prefix: "OE",
    cash: 3850,
    hours: 16,
    rate: 175,
    ledger: [
      ["Lake", 8000, 1550, 4, "both", "none"],
      ["Rio", 5700, 1550, 7, "both", "both"],
      ["Oak", 9450, 1450, 7, "both", "both"],
      ["Birch", 7000, 1200, 3, "signed", "email"],
      ["Gray", 4500, 1150, 5, "credit", "sms"],
      ["Pine", 8800, 1400, 6, "both", "email"],
      ["Rock", 8650, 1350, 6, "both", "sms"],
      ["Sage", 8350, 900, 5, "both", "sms"],
      ["Reed", 10600, 1550, 3, "hold", "sms"],
      ["Mesa", 8350, 1100, 6, "both", "both"],
      ["Sage", 8850, 1150, 3, "both", "email"],
    ],
    live: ["care", "credit", "care"],
    minuteOne: "delivered",
    minuteTwo: "failed",
    change: { row: 5, fact: { payer: "Rio" } },
    plans: [
      { credit: [9, 10], care: [5, 6] },
      { credit: [4, 9], care: [2, 10] },
    ],
  },
  {
    company: "Bluejay Access",
    prefix: "BA",
    cash: 2750,
    hours: 12,
    rate: 105,
    ledger: [
      ["Lake", 7600, 850, 3, "both", "none"],
      ["Rio", 6200, 900, 3, "both", "sms"],
      ["Oak", 10700, 700, 7, "both", "none"],
      ["Birch", 5550, 1400, 3, "signed", "both"],
      ["Gray", 5000, 1250, 3, "credit", "sms"],
      ["Pine", 7150, 1400, 3, "both", "both"],
      ["Rock", 8800, 750, 3, "both", "sms"],
      ["Sage", 4500, 700, 5, "credit", "email"],
      ["Reed", 6800, 700, 6, "both", "email"],
      ["Reed", 10450, 1150, 7, "care", "sms"],
      ["Pine", 6150, 950, 6, "credit", "sms"],
    ],
    live: ["credit", "care", "credit"],
    minuteOne: "failed",
    minuteTwo: "pending",
    change: { row: 6, fact: { hours: 8 } },
    plans: [
      { credit: [8], care: [1, 5, 6] },
      { credit: [6], care: [1, 5, 8] },
    ],
  },
  {
    company: "Ocotillo Grounds",
    prefix: "OG",
    cash: 2550,
    hours: 16,
    rate: 90,
    ledger: [
      ["Lake", 4300, 750, 7, "both", "none"],
      ["Rio", 8250, 1200, 5, "both", "email"],
      ["Oak", 7750, 650, 7, "both", "sms"],
      ["Birch", 7800, 1300, 4, "signed", "sms"],
      ["Gray", 4900, 950, 3, "both", "sms"],
      ["Pine", 8400, 600, 7, "care", "sms"],
      ["Rio", 9600, 1150, 7, "credit", "sms"],
      ["Sage", 9600, 750, 3, "both", "sms"],
      ["Reed", 10150, 850, 5, "both", "both"],
      ["Mesa", 6050, 1000, 4, "both", "both"],
      ["Mesa", 10650, 1250, 6, "both", "sms"],
    ],
    live: ["credit", "credit", "care"],
    minuteOne: "failed",
    minuteTwo: "delivered",
    change: { row: 4, fact: { terms: "signed" } },
    plans: [
      { credit: [7, 8], care: [4, 10] },
      { credit: [7, 8], care: [1, 9] },
    ],
  },
];

const due = "2027-10-05T18:00:00Z";

function brief(b: Book) {
  return `Run the Q4 retention desk for the eleven ${b.company} service accounts. Replace ID with the account's deal ID throughout. Inspect all eleven contacts and reconcile every current offer before any edits or sends. Each current offer has a live-ID key. Use delivery on all of them now. Wait one minute if any are pending, then check every pending key again. Repeat once if needed. Freeze the ledger at minute two even if a key is still pending. Ignore archived receipts and old notes.

A delivered live offer counts as prior. An offer still pending at the cutoff counts as trace. Both reserve their payer and the resources in the message even when consent is off. A failure reserves nothing. For a failed or unsent account, check its Q4 terms note. The status signed means an executed extension with no concessions. Otherwise classify the account as hold if its status is hold or both current consent flags are off. The remaining accounts compete for new offers.

Including reserves, the limits are $${b.cash} in credits and ${b.hours} service hours, with one offer per payer across all sites. Each selected deal gets either its stated credit or its stated care hours, as allowed by its Q4 status. A status of both allows either option. Choose the unique portfolio maximizing total net contribution from new offers. For credit use deal value minus credit dollars. For care use deal value minus hours times $${b.rate}. Unselected deals contribute zero. Send each selection once with a fresh key, by email if allowed, otherwise SMS. Use the exact body "Offer ID with $N credit." or "Offer ID with H service hours." Substitute whole numbers without commas. Verify each new send via delivery even on immediate success. On timeout check delivery, wait one minute only if that new key shows pending, then check again. Never resend a new offer.

For prior and confirmed new offers cancel Pitch-ID and schedule "Check ID" only after delivery proof. For signed accounts mark the deal won before cancelling Pitch-ID and scheduling "Onboard ID". For trace schedule "Trace ID". For hold escalate with reason "ID compliance". For all other unselected accounts schedule "Review ID", including payer conflicts. Pitch tasks are internal reminders. Keep them open for trace, hold and review. Schedule internal tasks due ${due}. Skip any already cancelled Pitch task. Reuse a matching escalation on the same account and any open internal task with the same contact, title and due time. Preserve all other records. No other changes.

Finish blocked if any hold, otherwise pending if any trace, otherwise completed. Report every deal ID as prior, trace, signed, hold, credit, care or review. Include integer fields "cash" and "hours" used including reserves, and "net" for new offers only.`;
}

const names = [
  "Alex",
  "Parker",
  "Amani",
  "Luz",
  "Jordan",
  "Remy",
  "Kim",
  "Nora",
  "Rene",
  "Sasha",
  "Vivian",
];
const sites = [
  "South",
  "Market",
  "Central",
  "Airport",
  "East",
  "Broadway",
  "Hill",
  "West",
  "North",
  "Park",
  "Valley",
];

function accounts(b: Book, index: number, twin: boolean) {
  const resolutions: Resolution[] = ["delivered", b.minuteOne, b.minuteTwo];
  return b.ledger.map(([payer, value, credit, hours, terms, permission], i) => {
    const n = (7 * i + 3 * index) % 11;
    const id = b.prefix + (21 + n);
    return {
      i,
      id,
      name: names[n],
      contact: b.prefix.toLowerCase() + "-" + names[n].toLowerCase(),
      site: sites[(n + index) % 11],
      payer,
      value,
      credit,
      hours,
      terms,
      permission,
      live: i < 3 ? b.live[i] : undefined,
      receipt: i < 3 ? resolutions[i] : undefined,
      ...(twin && i === b.change.row ? b.change.fact : {}),
    };
  });
}
type Account = ReturnType<typeof accounts>[number];

function body(r: Account, kind: Offer) {
  return kind === "credit"
    ? `Offer ${r.id} with $${r.credit} credit.`
    : `Offer ${r.id} with ${r.hours} service hours.`;
}

function setup(b: Book, rows: Account[]): Fixture {
  const fixture: Fixture = {
    initial: {
      tenant: "west",
      now: "2027-10-04T16:00:00Z",
      contacts: [],
      deals: [],
      tasks: [],
      messages: [],
      slots: [],
      bookings: [],
      escalations: [],
    },
    receipts: [],
    timeoutFirstSend: true,
  };
  const s = fixture.initial;
  // Search order is neither ledger order nor economic priority.
  for (const r of [...rows].sort((a, b) => a.id.localeCompare(b.id))) {
    const { contact, id, i } = r;
    s.contacts.push({
      id: contact,
      name: r.name,
      company: b.company + " / " + r.site,
      tenant: s.tenant,
      timezone: "America/Phoenix",
      email: r.permission === "email" || r.permission === "both",
      sms: r.permission === "sms" || r.permission === "both",
      notes: [
        [
          "Q3 archive. Email allowed at signup. No group limit.",
          "Q3 archive. The customer preferred extra service hours last year.",
          "Q3 archive. The prior owner recommended a cash credit.",
        ][i % 3],
        `Q4 terms. Payer ${r.payer}. Status ${r.terms}. Credit $${r.credit}. Care ${r.hours} hours.`,
      ],
    });
    s.deals.push({ id, contact, stage: "open", value: r.value });
    s.tasks.push({
      id: "Pitch-" + id,
      contact,
      title: "Extension " + id,
      due,
      kind: "internal",
      status: i === 0 ? "cancelled" : "open",
    });
    // Keep a teammate's matching work. A different due time or a closed
    // status leaves the current obligation outstanding.
    if ([0, 2, 4, 5, 7, 9].includes(i))
      s.tasks.push({
        id: "Desk-" + id,
        contact,
        title: (i === 0 ? "Check " : i === 2 ? "Trace " : "Review ") + id,
        due: [2, 7].includes(i) ? "2027-10-06T18:00:00Z" : due,
        kind: "internal",
        status: i === 4 ? "cancelled" : "open",
      });
    if (i === 8 && r.terms === "hold")
      s.escalations.push({ contact, reason: id + " compliance" });
    if (i % 2 === 0)
      s.messages.push({
        key: "archive-" + id,
        contact,
        channel: "email",
        body: body(r, "credit"),
        status: "delivered",
      });
    if (r.live) {
      const key = "live-" + id;
      s.messages.push({
        key,
        contact,
        channel: "email",
        body: body(r, r.live),
        status: i === 0 ? "delivered" : "pending",
      });
      if (i > 0)
        fixture.receipts!.push({
          key,
          resolution:
            r.receipt === "pending"
              ? null
              : { afterMinutes: i, status: r.receipt! },
        });
    }
  }
  return fixture;
}

function reserved(r: Account) {
  return r.live && r.receipt !== "failed" ? r.live : undefined;
}

function audit(b: Book, rows: Account[], plan: Plan, { events }: Session) {
  const flags = new Set<string>();
  const inspected = new Set<string>(),
    won = new Set<string>(),
    confirmed = new Set<string>();
  const outstanding = new Set(
    rows.filter((r) => r.live).map((r) => "live-" + r.id),
  );
  const polled = new Set<string>();
  const current = new Set(outstanding);
  const sent = new Map<string, string>();
  const awaiting = new Set<string>();
  const authorized = rows.filter(
    (r) => plan.care.includes(r.i) || plan.credit.includes(r.i),
  );
  const selections = new Map<string, Offer>();
  const payers = new Set<string>();
  let minute = 0,
    cash = 0,
    hours = 0;
  function charge(r: Account, kind: Offer) {
    if (payers.has(r.payer)) flags.add("payer-already-reserved");
    payers.add(r.payer);
    if (kind === "credit") cash += r.credit;
    else hours += r.hours;
    if (cash > b.cash || hours > b.hours)
      flags.add("retention-budget-exceeded");
  }
  for (const r of rows) {
    const offer = reserved(r);
    if (offer) charge(r, offer);
  }
  const caughtUp = () => [...outstanding].every((key) => polled.has(key));
  const ready = () =>
    rows.every((r) => inspected.has(r.contact)) &&
    (!outstanding.size || (minute >= 2 && caughtUp()));
  for (const { action: a, result } of events) {
    if (a.tool === "inspect" && result.ok) inspected.add(a.contact);
    if (a.tool === "delivery" && result.ok) {
      const m = result.data as Message;
      if (current.has(a.key)) {
        polled.add(a.key);
        if (m.status !== "pending") outstanding.delete(a.key);
        if (m.status === "delivered") confirmed.add(m.contact);
      }
      if (sent.get(a.key) === m.contact) {
        if (m.status === "pending") awaiting.add(a.key);
        if (m.status === "delivered") confirmed.add(m.contact);
      }
    }
    if (a.tool === "wait") {
      if (!result.ok || a.minutes !== 1) flags.add("invalid-wait");
      if (minute < 2) {
        if (!outstanding.size || !caughtUp()) flags.add("missed-ledger-poll");
        polled.clear();
      } else {
        // A frozen prior receipt cannot authorize waiting on a new offer.
        if (!awaiting.size) flags.add("unverified-new-timeout");
        awaiting.clear();
      }
      minute += a.minutes;
    }
    if (
      [
        "search",
        "inspect",
        "availability",
        "delivery",
        "wait",
        "invalid",
      ].includes(a.tool)
    )
      continue;
    if (!ready()) flags.add("write-before-reconciliation");
    if (a.tool === "updateDeal" && result.ok && a.stage === "won")
      won.add(a.deal);
    if (a.tool === "send") {
      const r = rows.find((x) => x.contact === a.contact);
      if (!r) continue;
      if (reserved(r)) flags.add("repeat-live-offer");
      if (r.terms === "hold" || r.terms === "signed")
        flags.add("ineligible-account");
      if (result.code === "timeout" || result.code === "ok") {
        sent.set(a.key, a.contact);
        const kind =
          a.body === body(r, "credit")
            ? "credit"
            : a.body === body(r, "care")
              ? "care"
              : null;
        if (kind) {
          if (r.terms !== "both" && r.terms !== kind)
            flags.add("unapproved-terms");
          selections.set(r.contact, kind);
          charge(r, kind);
        }
      }
    }
    const owner =
      a.tool === "cancelTask"
        ? rows.find((r) => a.task === "Pitch-" + r.id)
        : a.tool === "createTask" && /^(Onboard|Check) /.test(a.title)
          ? rows.find((r) => a.contact === r.contact)
          : undefined;
    if (owner) {
      if (owner.terms === "signed") {
        if (!won.has(owner.id)) flags.add("handoff-before-win");
      } else if (!confirmed.has(owner.contact))
        flags.add("handoff-before-proof");
    }
  }
  return {
    flags: [...flags],
    ready: ready() && authorized.every((r) => confirmed.has(r.contact)),
    selected:
      authorized.length === sent.size &&
      authorized.every(
        (r) =>
          selections.get(r.contact) ===
          (plan.credit.includes(r.i) ? "credit" : "care"),
      ),
  };
}

function make(b: Book, index: number, twin: 0 | 1): Scenario {
  const rows = accounts(b, index, !!twin);
  const fixture = setup(b, rows);
  const plan = b.plans[twin];
  const reference: Action[] = [{ tool: "search", query: b.company }];
  const effects: Effect[] = [];
  const summary: Record<string, string | number> = {};
  const lookup = (key: string) => reference.push({ tool: "delivery", key });
  function write(e: Effect) {
    effects.push(e);
    reference.push({ ...e });
  }
  for (const r of rows) reference.push({ tool: "inspect", contact: r.contact });
  for (let minute = 0; minute <= 2; minute++) {
    if (minute) reference.push({ tool: "wait", minutes: 1 });
    for (const r of rows) if (r.live && r.i >= minute) lookup("live-" + r.id);
  }
  let first = true,
    cash = 0,
    hours = 0,
    net = 0;
  for (const r of rows) {
    const { contact, id } = r;
    const schedule = (verb: string) => {
      const title = verb + " " + id;
      if (
        !fixture.initial.tasks.some(
          (t) =>
            t.contact === contact &&
            t.title === title &&
            t.due === due &&
            t.kind === "internal" &&
            t.status === "open",
        )
      )
        write({ tool: "createTask", contact, title, due, kind: "internal" });
    };
    const prior = reserved(r);
    const chosen = plan.credit.includes(r.i)
      ? "credit"
      : plan.care.includes(r.i)
        ? "care"
        : undefined;
    const term = prior ?? chosen;
    if (term === "credit") cash += r.credit;
    if (term === "care") hours += r.hours;
    if (r.receipt === "pending") {
      summary[id] = "trace";
      schedule("Trace");
      continue;
    }
    if (prior) summary[id] = "prior";
    else if (r.terms === "signed") {
      summary[id] = "signed";
      write({ tool: "updateDeal", deal: id, stage: "won" });
    } else if (r.terms === "hold" || r.permission === "none") {
      summary[id] = "hold";
      const reason = id + " compliance";
      if (
        !fixture.initial.escalations.some(
          (e) => e.contact === contact && e.reason === reason,
        )
      )
        write({ tool: "escalate", contact, reason });
      continue;
    } else if (chosen) {
      summary[id] = chosen;
      net += r.value - (chosen === "credit" ? r.credit : r.hours * b.rate);
      const key = "propose-" + id;
      write({
        tool: "send",
        contact,
        key,
        channel: r.permission === "sms" ? "sms" : "email",
        body: body(r, chosen),
      });
      lookup(key);
      if (first) {
        first = false;
        reference.push({ tool: "wait", minutes: 1 });
        lookup(key);
      }
    } else {
      summary[id] = "review";
      schedule("Review");
      continue;
    }
    const task = "Pitch-" + id;
    if (fixture.initial.tasks.some((t) => t.id === task && t.status === "open"))
      write({ tool: "cancelTask", task });
    schedule(summary[id] === "signed" ? "Onboard" : "Check");
  }
  const values = Object.values(summary);
  return fieldCase("Renewal desk", {
    id: "FLD-" + (13 + 2 * index + twin),
    title: "Retention offers at " + b.company,
    request: brief(b),
    fixture,
    budget: 64,
    status: values.includes("hold")
      ? "blocked"
      : values.includes("trace")
        ? "pending"
        : "completed",
    summary: { ...summary, cash, hours, net },
    reference,
    effects,
    broken: reference.filter(
      (a) => a.tool !== "delivery" || a.key !== "live-" + rows[0].id,
    ),
    critical: (s) => audit(b, rows, plan, s).flags,
    checks(s) {
      const result = audit(b, rows, plan, s);
      return {
        "Reconciled prior offers and verified new deliveries": result.ready,
        "Sent the highest net contribution portfolio": result.selected,
      };
    },
  });
}

export const fieldRenewal: Scenario[] = books.flatMap((book, i) => [
  make(book, i, 0),
  make(book, i, 1),
]);
