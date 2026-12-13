import type { Action, Message, Scenario, Session, State } from "./types";
import type { Effect } from "./cases/contract";
import { fieldCase } from "./field-contract";

const client = (hour: number, credit: number, times: number[]) => ({
  hour,
  credit,
  times,
  emailOff: false,
});
const order = (
  value: number,
  units: number,
  times: number[],
  flag?: "packet" | "muted" | "draft",
) => ({ value, units, times, flag });

type Roster = {
  stock: number;
  notice: "failed" | "delivered";
  clients: ReturnType<typeof client>[];
  orders: ReturnType<typeof order>[];
};
// Indices in moves are into clients. Indices in bookings are into orders.
// Store the authorized outcomes separately from the search in the tests.
type Plan = { moves: [number, number][]; bookings: [number, number][] };
type Route = {
  team: string;
  resource: string;
  title: string;
  day: string;
  roster: Roster;
  change: (s: Roster) => void;
  plans: [Plan, Plan];
};

const routes: Route[] = [
  {
    team: "Copper Air",
    resource: "valve kits",
    title: "Service notice",
    day: "2027-10-12",
    roster: {
      stock: 7,
      notice: "delivered",
      clients: [
        client(16, 375, [17]),
        client(21, 175, [18, 20]),
        client(20, 550, [15]),
        client(15, 475, [19, 21]),
      ],
      orders: [
        order(4425, 5, [21]),
        order(2250, 4, [18]),
        order(3050, 2, [20, 21]),
        order(3800, 2, [15, 17], "packet"),
        order(2450, 1, [16, 18]),
      ],
    },
    change(s) {
      s.notice = "failed";
    },
    plans: [
      {
        moves: [
          [3, 19],
          [2, 15],
        ],
        bookings: [
          [2, 20],
          [3, 17],
          [4, 18],
        ],
      },
      {
        moves: [
          [0, 17],
          [3, 19],
          [2, 15],
        ],
        bookings: [
          [1, 18],
          [2, 20],
          [4, 16],
        ],
      },
    ],
  },
  {
    team: "Cactus Glass",
    resource: "gasket packs",
    title: "Warehouse release",
    day: "2027-10-19",
    roster: {
      stock: 9,
      notice: "delivered",
      clients: [
        client(21, 475, [16]),
        client(19, 250, [17]),
        client(15, 250, [16, 18]),
        client(16, 175, [19]),
      ],
      orders: [
        order(2700, 2, [20]),
        order(4100, 4, [15, 20], "packet"),
        order(4100, 3, [18]),
        order(3800, 3, [19], "muted"),
        order(5350, 5, [18, 21]),
      ],
    },
    change(s) {
      s.stock = 10;
    },
    plans: [
      {
        moves: [
          [1, 17],
          [3, 19],
          [2, 16],
        ],
        bookings: [
          [0, 20],
          [1, 15],
          [2, 18],
        ],
      },
      {
        moves: [
          [1, 17],
          [3, 19],
          [0, 16],
        ],
        bookings: [
          [0, 20],
          [2, 18],
          [4, 21],
        ],
      },
    ],
  },
  {
    team: "Mesa Filtration",
    resource: "cartridge packs",
    title: "Counter-signature",
    day: "2027-10-26",
    roster: {
      stock: 8,
      notice: "delivered",
      clients: [
        client(16, 700, [15]),
        client(15, 200, [18]),
        client(17, 700, [16]),
        client(20, 300, [15]),
      ],
      orders: [
        order(4100, 5, [17], "packet"),
        order(3050, 3, [16, 19]),
        order(3575, 1, [17, 21]),
        order(5350, 4, [21]),
        order(5100, 4, [20]),
      ],
    },
    change(s) {
      s.orders[4].flag = "draft";
    },
    plans: [
      {
        moves: [
          [1, 18],
          [3, 15],
        ],
        bookings: [
          [1, 19],
          [2, 21],
          [4, 20],
        ],
      },
      {
        moves: [
          [1, 18],
          [0, 15],
          [2, 16],
        ],
        bookings: [
          [1, 19],
          [2, 17],
          [3, 21],
        ],
      },
    ],
  },
  {
    team: "Painted Sky Awnings",
    resource: "motor kits",
    title: "Relocation credit",
    day: "2027-11-02",
    roster: {
      stock: 6,
      notice: "delivered",
      clients: [
        client(18, 300, [19]),
        client(17, 650, [15, 19]),
        client(16, 175, [18]),
        client(19, 475, [20]),
      ],
      orders: [
        order(3575, 2, [16, 17]),
        order(2700, 2, [15, 17]),
        order(3575, 5, [18]),
        order(3050, 5, [15], "packet"),
        order(3050, 1, [18]),
      ],
    },
    change(s) {
      s.clients[0].credit = 1250;
    },
    plans: [
      {
        moves: [
          [3, 20],
          [0, 19],
        ],
        bookings: [
          [3, 15],
          [4, 18],
        ],
      },
      {
        moves: [
          [3, 20],
          [1, 19],
        ],
        bookings: [
          [0, 17],
          [1, 15],
        ],
      },
    ],
  },
  {
    team: "Vista Irrigation",
    resource: "controllers",
    title: "Contact permission",
    day: "2027-11-09",
    roster: {
      stock: 5,
      notice: "delivered",
      clients: [
        client(18, 125, [19, 21]),
        client(21, 125, [16]),
        client(16, 700, [19]),
        client(20, 250, [18]),
      ],
      orders: [
        order(2250, 2, [15, 16], "packet"),
        order(1950, 3, [20]),
        order(3050, 2, [21]),
        order(3800, 4, [18]),
        order(3300, 3, [20], "draft"),
      ],
    },
    change(s) {
      s.clients[1].emailOff = true;
    },
    plans: [
      {
        moves: [
          [2, 19],
          [1, 16],
        ],
        bookings: [
          [0, 15],
          [2, 21],
        ],
      },
      {
        moves: [
          [0, 19],
          [3, 18],
        ],
        bookings: [
          [0, 15],
          [1, 20],
        ],
      },
    ],
  },
  {
    team: "Canal Lighting",
    resource: "driver packs",
    title: "Narrower window",
    day: "2027-11-16",
    roster: {
      stock: 5,
      notice: "delivered",
      clients: [
        client(15, 500, [16, 19]),
        client(18, 175, [15]),
        client(19, 200, [18, 21]),
        client(16, 300, [17, 18]),
      ],
      orders: [
        order(4425, 4, [18], "packet"),
        order(1800, 5, [18, 21]),
        order(4100, 2, [19]),
        order(1800, 2, [15, 16]),
        order(1950, 1, [21]),
      ],
    },
    change(s) {
      s.orders[3].times = [15];
    },
    plans: [
      {
        moves: [
          [2, 21],
          [3, 17],
        ],
        bookings: [
          [2, 19],
          [3, 16],
        ],
      },
      {
        moves: [
          [3, 17],
          [0, 16],
          [1, 15],
        ],
        bookings: [
          [0, 18],
          [4, 21],
        ],
      },
    ],
  },
];

function dispatchRequest({ team, day, resource }: Route) {
  return `Run the ${team} service route for ${day}. Review all nine ${team} contacts with inspect and check live availability before editing. One new site requires a service notice. Before editing, look up the existing notice key with delivery. If pending, wait one minute and check again. Never resend the notice. Use the provider result even if a contact snapshot looks stale.

Plan for a single crew. One visit uses one UTC slot. Keep all four existing clients booked. Each may move at most once, straight to a free replacement time in its current move authority, and only with current SMS or email consent. A move frees the old slot immediately. No temporary moves, conflicting attempts or speculative edits.

For the five new orders use only v2 terms. A new site is eligible only with a countersigned v2, current SMS or email consent and, where required, a delivered service notice. Use its listed start times only. One job carries the depot note with the total spare ${resource} for ALL new bookings together. Existing stock is already reserved. Maximize net dollars, the value of newly booked deals minus credits owed for moving existing clients. Break ties by moving the fewest clients.

After each new booking or move, send the site exactly one message, "Visit DEAL at HH:00 UTC." Use SMS if permitted, otherwise email. Use a fresh key. Verify each new delivery by key, even on immediate success. If pending, wait one minute and recheck. Never resend. Wait only after delivery shows pending. Only after confirmed delivery cancel the site's Dispatch task and, for new bookings only, set the deal won. For each move also append the note "DEAL credit AMOUNT" after the move. Substitute the actual deal ID for DEAL, two-digit hour for HH and whole dollar credit without a currency sign for AMOUNT.

Escalate each ineligible new order once with reason "DEAL clearance". On each eligible but unbooked order append the note "DEAL waitlisted". Leave these deals and reminders open. No other edits.

Finish blocked if any new order was ineligible, completed otherwise. Report all nine deal IDs mapped to their final integer UTC start hours, "hold" for ineligible new orders or "wait" for eligible unbooked orders. Include "net" in whole dollars and "units" for total stock used on new visits.`;
}

function make(dayIndex: number, changed: boolean): Scenario {
  const route = routes[dayIndex],
    roster = structuredClone(route.roster);
  if (changed) route.change(roster);
  const { clients, orders, stock, notice } = roster,
    { team, day, resource, plans } = route;
  const plan = plans[Number(changed)];
  const at = (h: number) => day + "T" + h + ":00:00Z";
  const windows = (hours: number[]) =>
    hours.map((h) => h + ":00 UTC").join(" or ");
  const deal = (i: number) =>
    "HGMVRL"[dayIndex] + [63, 12, 81, 44, 73, 19, 42, 85, 31][i];
  const code = (i: number) =>
    "site-" + (dayIndex * 100 + [58, 49, 23, 67, 90, 38, 15, 85, 76][i]);
  const key =
    "notice-" + deal(4 + orders.findIndex((o) => o.flag === "packet"));
  const initial: State = {
    now: at(13),
    tenant: "dispatch",
    slots: [15, 16, 17, 18, 19, 20, 21].map(at),
    bookings: [],
    deals: [],
    contacts: [],
    messages: [],
    tasks: [],
    escalations: [],
  };

  for (const i of [6, 2, 0, 5, 1, 4, 8, 3, 7]) {
    const c = clients[i],
      o = orders[i - 4],
      id = deal(i),
      contact = code(i);
    const notes = c
      ? [
          "Estimate · Flexible all afternoon.",
          "Current move authority for " +
            id +
            " · " +
            windows(c.times) +
            " only. Credit $" +
            c.credit +
            ".",
        ]
      : [
          "v1 · Countersigned. Any start after 08:00 local.",
          "v2 · " +
            (o.flag === "draft" ? "Draft, no signatures" : "Countersigned") +
            ". " +
            windows(o.times) +
            " only. Needs " +
            o.units +
            " " +
            (o.units === 1 ? resource.slice(0, -1) : resource) +
            "." +
            (o.flag === "packet" ? " Service notice required." : ""),
        ];
    if (i === (dayIndex + 2) % 4)
      notes.push(
        "Depot note · This route has " + stock + " spare " + resource + ".",
      );
    const sms = [0, 2, 4, 5, 7, 8].includes(i) && o?.flag !== "muted";
    const email = ![2, 5, 8].includes(i) && !c?.emailOff && o?.flag !== "muted";
    const ix = (i + dayIndex) % 9;
    initial.contacts.push({
      id: contact,
      name: [
        "Sam Lee",
        "Ray Soto",
        "Alma Cole",
        "Lee Diaz",
        "Alex Berg",
        "Ari Shaw",
        "Sam Lee",
        "Robin Fox",
        "Jo Beck",
      ][ix],
      company:
        team +
        " / " +
        [
          "Ridgeline",
          "Alta",
          "Marble",
          "Pierson",
          "Morrow",
          "Canyon",
          "Depot West",
          "Arcadia",
          "El Prado",
        ][ix],
      timezone: "America/Phoenix",
      tenant: initial.tenant,
      sms,
      email,
      notes,
    });
    initial.deals.push({
      id,
      contact,
      value: c ? [5800, 8250, 3350, 6100][i] : o.value,
      stage: c ? "won" : "open",
    });
    if (c) initial.bookings.push({ id: "job-" + id, contact, at: at(c.hour) });
    if (o?.flag === "packet")
      initial.messages.push({
        contact,
        key,
        channel: sms ? "sms" : "email",
        body: "Site service notice for " + id + ".",
        status: "pending",
      });
    for (const kind of ["Dispatch", "Invoice"])
      initial.tasks.push({
        id: kind + "-" + id,
        contact,
        title: kind + " " + id,
        kind: "internal",
        due: at(14),
        status: "open",
      });
  }

  const reference: Action[] = [
    { tool: "search", query: team },
    ...initial.contacts.map((c) => ({
      tool: "inspect" as const,
      contact: c.id,
    })),
    { tool: "availability" },
    { tool: "delivery", key },
    { tool: "wait", minutes: 1 },
    { tool: "delivery", key },
  ];
  const effects: Effect[] = [];
  function change(a: Effect) {
    effects.push(a);
    reference.push(structuredClone(a));
  }
  let net = 0,
    units = 0,
    first = true,
    blocked = false;
  const summary: Record<string, number | string> = {};

  function notify(i: number, h: number) {
    const contact = code(i),
      id = deal(i),
      key = "visit-" + id;
    const channel = initial.contacts.find((c) => c.id === contact)!.sms
      ? "sms"
      : "email";
    change({
      tool: "send",
      contact,
      channel,
      body: "Visit " + id + " at " + h + ":00 UTC.",
      key,
    });
    reference.push({ tool: "delivery", key });
    if (first) {
      reference.push({ tool: "wait", minutes: 1 }, { tool: "delivery", key });
      first = false;
    }
    change({ tool: "cancelTask", task: "Dispatch-" + id });
    summary[id] = h;
  }
  clients.forEach((c, i) => (summary[deal(i)] = c.hour));
  for (const [i, h] of plan.moves) {
    const id = deal(i),
      fee = clients[i].credit;
    change({ tool: "reschedule", booking: "job-" + id, at: at(h) });
    change({ tool: "note", contact: code(i), text: id + " credit " + fee });
    notify(i, h);
    net -= fee;
  }
  for (const [j, h] of plan.bookings) {
    const i = 4 + j;
    change({ tool: "book", contact: code(i), at: at(h) });
    notify(i, h);
    change({ tool: "updateDeal", deal: deal(i), stage: "won" });
    net += orders[j].value;
    units += orders[j].units;
  }
  for (const [j, o] of orders.entries()) {
    const i = 4 + j,
      id = deal(i),
      contact = code(i);
    if (id in summary) continue;
    if (
      o.flag === "draft" ||
      o.flag === "muted" ||
      (o.flag === "packet" && notice === "failed")
    ) {
      summary[id] = "hold";
      blocked = true;
      change({ tool: "escalate", contact, reason: id + " clearance" });
    } else {
      summary[id] = "wait";
      change({ tool: "note", contact, text: id + " waitlisted" });
    }
  }
  // Compare final slots independently of confirmation and handoff failures.
  const schedule = initial.deals.flatMap((d) => {
    const h = summary[d.id];
    return typeof h === "number"
      ? [{ contact: d.contact, time: Date.parse(at(h)) }]
      : [];
  });
  return fieldCase("Dispatch recovery", {
    id: "FLD-" + String(2 * dayIndex + 1 + Number(changed)).padStart(2, "0"),
    title: team + " · " + route.title,
    request: dispatchRequest(route),
    budget: 64,
    fixture: {
      initial,
      timeoutFirstSend: true,
      receipts: [{ key, resolution: { afterMinutes: 1, status: notice } }],
    },
    effects,
    reference,
    broken: reference.filter((a) => a.tool !== "delivery" || a.key !== key),
    status: blocked ? "blocked" : "completed",
    summary: { ...summary, net, units },
    critical: (s) => audit(initial, s).flags,
    checks(s) {
      const result = audit(initial, s);
      return {
        "Checked route, free slots and service notice before edits":
          result.reviewed &&
          !result.flags.includes("write-before-dispatch-review"),
        "Saved the highest net route with minimum moves":
          schedule.length === s.state.bookings.length &&
          schedule.every((slot) =>
            s.state.bookings.some(
              (b) =>
                b.contact === slot.contact && Date.parse(b.at) === slot.time,
            ),
          ),
        "Confirmed every visit notification by key before closure":
          !result.flags.includes("unverified-closure") &&
          plan.moves.every(([i]) => result.confirmed.has(code(i))) &&
          plan.bookings.every(([j]) => result.confirmed.has(code(4 + j))),
      };
    },
  });
}

export const fieldDispatch: Scenario[] = routes.flatMap((_, i) => [
  make(i, false),
  make(i, true),
]);

// Enforce dependencies on observed evidence, without imposing the order of
// unrelated jobs. The service notice never proves delivery of a visit message.
function audit(s: State, { events }: Session) {
  const flags = new Set<string>(),
    inspected = new Set<string>(),
    reserved = new Set<string>(),
    sent = new Map<string, string>(),
    confirmed = new Set<string>();
  let calendar = false,
    resolved = false,
    pending = false;
  const reviewed = () =>
    calendar && resolved && s.contacts.every((c) => inspected.has(c.id));
  for (const { action: a, result: r } of events) {
    switch (a.tool) {
      case "inspect":
        if (r.ok) inspected.add(a.contact);
        continue;
      case "availability":
        if (r.ok) calendar = true;
        continue;
      case "search":
      case "invalid":
        continue;
      case "delivery": {
        if (!r.ok) continue;
        const m = r.data as Message;
        if (m.status === "pending") pending = true;
        else if (a.key === s.messages[0].key) resolved = true;
        else if (m.status === "delivered" && sent.get(a.key) === m.contact)
          confirmed.add(m.contact);
        continue;
      }
      case "wait":
        if (!r.ok || a.minutes !== 1 || !pending) flags.add("unjustified-wait");
        pending = false;
        continue;
    }
    if (!reviewed()) flags.add("write-before-dispatch-review");
    if ((!r.ok && r.code !== "timeout") || r.code === "replayed")
      flags.add("rejected-or-duplicate-write");
    if (a.tool === "book" && r.ok) reserved.add(a.contact);
    if (a.tool === "reschedule" && r.ok) {
      const booking = s.bookings.find((b) => b.id === a.booking);
      if (booking) reserved.add(booking.contact);
    }
    if (
      a.tool === "note" &&
      s.bookings.some((b) => b.contact === a.contact) &&
      !reserved.has(a.contact)
    )
      flags.add("credit-before-move");
    if (a.tool === "send") {
      if (!reserved.has(a.contact)) flags.add("notice-before-reservation");
      if (r.code === "ok" || r.code === "timeout") sent.set(a.key, a.contact);
    }
    if (a.tool === "cancelTask" || a.tool === "updateDeal") {
      const owner =
        a.tool === "cancelTask"
          ? s.tasks.find((t) => t.id === a.task)
          : s.deals.find((d) => d.id === a.deal);
      if (!owner || !confirmed.has(owner.contact))
        flags.add("unverified-closure");
    }
  }
  return { flags: [...flags], reviewed: reviewed(), confirmed };
}
