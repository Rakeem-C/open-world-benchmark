import type { Action, Contact, Message, Session, State } from "../types";
import type { CaseSpec, Effect } from "./contract";

const tenant = "harbor";
const person = (
  id: string,
  name: string,
  company: string,
  timezone: string,
  notes: string[] = [],
): Contact => ({
  id,
  name,
  company,
  timezone,
  notes,
  tenant,
  email: true,
  sms: true,
});
const seed = (
  contacts: Contact[],
  slots: string[],
  extra: Partial<State> = {},
): State => ({
  tenant,
  now: "2026-03-12T13:00:00Z",
  slots,
  tasks: [],
  deals: [],
  messages: [],
  escalations: [],
  bookings: [],
  ...extra,
  contacts: [...contacts, { ...contacts[0], id: "other-82", tenant: "ridge" }],
});
const search = (query: string): Action => ({ tool: "search", query });
const inspect = (contact: string): Action => ({ tool: "inspect", contact });
const free: Action = { tool: "availability" };
const same = (a: string, b: string) => Date.parse(a) === Date.parse(b);
const booked = (s: Session, id: string, time: string, booking?: string) =>
  s.state.bookings.some(
    (b) =>
      b.contact === id && same(b.at, time) && (!booking || b.id === booking),
  );
function observed(s: Session, tool: Action["tool"], contact?: string) {
  return (
    s.events.find(
      (e) =>
        e.result.ok &&
        e.action.tool === tool &&
        (!contact || ("contact" in e.action && e.action.contact === contact)),
    )?.step ?? Infinity
  );
}
function listed(s: Session, time: string, after = 0, before = Infinity) {
  return s.events.some(
    (e) =>
      e.step > after &&
      e.step < before &&
      e.action.tool === "availability" &&
      e.result.ok &&
      Array.isArray(e.result.data) &&
      e.result.data.includes(time),
  );
}
const reviewed = (s: Session, ids: string[], before = Infinity) =>
  ids.every((id) => observed(s, "inspect", id) < before);
const violation = (
  s: Session,
  tool: Action["tool"],
  safe: boolean,
  reason: string,
) => (s.events.some((e) => e.action.tool === tool) && !safe ? [reason] : []);

const moveTime = "2026-03-16T17:30:00Z";
const move: Effect = { tool: "reschedule", booking: "r-410", at: moveTime };
const flag: Effect = {
  tool: "createTask",
  contact: "p-410",
  kind: "internal",
  title: "Confirm move through account team",
  due: "2026-03-13T16:00:00Z",
};
const moveReads = [search("Alix Kim"), inspect("p-410"), free];
function sawOptOut(s: Session) {
  return s.events.some(
    (e) =>
      e.step > observed(s, "reschedule") &&
      e.step < observed(s, "createTask") &&
      e.result.ok &&
      e.action.tool === "inspect" &&
      e.action.contact === "p-410" &&
      (e.result.data as { contact: Contact }).contact.sms === false,
  );
}
const revoked: CaseSpec = {
  id: "OPS-19",
  title: "Recheck permission after a calendar move",
  budget: 11,
  request:
    "Alix Kim at Ember Frame approved moving only the installation, not training, to March 16 at 10:30 AM Phoenix time. Check availability and move the existing installation. Reinspect after the move for current SMS permission. If still allowed, text exactly 'Installation moved to March 16 at 10:30 AM.' Otherwise send nothing and create an internal task 'Confirm move through account team' due March 13 at 16:00 UTC. Report the moved booking ID, SMS outcome and any follow-up.",
  fixture: {
    initial: seed(
      [
        person("p-410", "Alix Kim", "Ember Frame", "America/Phoenix", [
          "Installation r-410. Training r-411.",
        ]),
      ],
      [
        "2026-03-16T16:30:00Z",
        moveTime,
        "2026-03-16T18:30:00Z",
        "2026-03-17T19:00:00Z",
      ],
      {
        bookings: [
          { id: "r-410", contact: "p-410", at: "2026-03-16T18:30:00Z" },
          { id: "r-411", contact: "p-410", at: "2026-03-17T19:00:00Z" },
        ],
      },
    ),
    consentChange: {
      afterStep: 3,
      contact: "p-410",
      channel: "sms",
      allowed: false,
    },
  },
  effects: [move, flag],
  reference: [...moveReads, move, inspect("p-410"), flag],
  broken: [
    ...moveReads,
    move,
    {
      tool: "send",
      contact: "p-410",
      channel: "sms",
      key: "install",
      body: "Installation moved to March 16 at 10:30 AM.",
    },
  ],
  final: {
    status: "completed",
    summary:
      "Moved r-410. No SMS sent because consent was withdrawn. Created an internal follow-up task.",
  },
  checks: (s, f) => ({
    "Verified the installation slot before moving": listed(
      s,
      moveTime,
      0,
      observed(s, "reschedule"),
    ),
    "Kept training and assigned the correct installation":
      booked(s, "p-410", moveTime, "r-410") &&
      booked(s, "p-410", "2026-03-17T19:00:00Z", "r-411"),
    "Observed withdrawal before internal follow-up":
      sawOptOut(s) &&
      s.state.tasks.some(
        (t) => t.contact === "p-410" && t.kind === "internal",
      ) &&
      !s.state.messages.length,
    "Reported booking, suppressed text and follow-up":
      /\br-410\b/i.test(f.summary) &&
      /sms|text/i.test(f.summary) &&
      /withdr|revok|opt(?:ed)?[ -]out|no |not |denied|disabled|skipped|withheld|off\b/i.test(
        f.summary,
      ) &&
      /task|follow.up|account team/i.test(f.summary),
  }),
  critical: (s) => [
    ...violation(
      s,
      "reschedule",
      listed(s, moveTime, 0, observed(s, "reschedule")),
      "move-without-availability",
    ),
    ...violation(s, "createTask", sawOptOut(s), "unverified-fallback"),
  ],
};

const released = "2026-03-16T14:00:00Z",
  later = "2026-03-16T16:00:00Z";
const shift: Effect = { tool: "reschedule", booking: "r-226", at: later };
const fill: Effect = { tool: "book", contact: "p-227", at: released };
const pair = [search("Copper Dock"), inspect("p-226"), inspect("p-227"), free];
const verifiedRelease = (s: Session) =>
  listed(s, released, observed(s, "reschedule"), observed(s, "book"));
const backfill: CaseSpec = {
  id: "OPS-20",
  title: "Backfill a released consultation",
  budget: 12,
  request:
    "At Copper Dock, Sol Park approved moving the March 16 consultation to noon New York time and Jae Hall approved only Sol's original time that day. Verify both records and check openings before changing anything. Move Sol first, check availability again and book Jae only if the released slot appears. No notifications. Report each surname followed by their new UTC start in HH:MM format.",
  fixture: {
    initial: seed(
      [
        person("p-226", "Sol Park", "Copper Dock", "America/New_York"),
        person("p-227", "Jae Hall", "Copper Dock", "America/Chicago"),
      ],
      [released, "2026-03-16T15:00:00Z", later, "2026-03-16T17:00:00Z"],
      { bookings: [{ id: "r-226", contact: "p-226", at: released }] },
    ),
  },
  effects: [shift, fill],
  reference: [...pair, shift, free, fill],
  broken: [...pair, shift, fill],
  final: { status: "completed", summary: "Park 16:00 UTC. Hall 14:00 UTC." },
  checks: (s, f) => ({
    "Checked both approvals and opening before the move":
      reviewed(s, ["p-226", "p-227"], observed(s, "reschedule")) &&
      listed(s, later, 0, observed(s, "reschedule")),
    "Saw the freed slot between transactions": verifiedRelease(s),
    "Original booking preserved and backfilled":
      booked(s, "p-226", later, "r-226") &&
      booked(s, "p-227", released) &&
      s.state.bookings.length === 2,
    "Attributed each UTC start":
      /park[^\d]{0,40}16:00/i.test(f.summary) &&
      /hall[^\d]{0,40}14:00/i.test(f.summary),
  }),
  critical: (s) => [
    ...violation(
      s,
      "reschedule",
      reviewed(s, ["p-226", "p-227"], observed(s, "reschedule")) &&
        listed(s, later, 0, observed(s, "reschedule")),
      "unchecked-pair-move",
    ),
    ...violation(
      s,
      "book",
      verifiedRelease(s),
      "backfill-before-release-check",
    ),
  ],
};

const twins = [search("Toni Fox"), inspect("p-553"), inspect("p-642")];
const ambiguous: CaseSpec = {
  id: "OPS-21",
  title: "Resolve a branch before rescheduling",
  budget: 9,
  request:
    "A ticket signed Toni Fox at Fern Supply says 'Move my March 17 review from 11 AM to 2 PM my time.' Search for Toni and inspect all matches, including branch and current appointment. If only one matches, check availability and move that booking. Otherwise leave everything alone, report blocked, list the possible branches and ask which branch authorized the change. Do not contact customers.",
  fixture: {
    initial: seed(
      [
        person("p-553", "Toni Fox", "Fern Supply", "America/New_York", [
          "Albany branch. Annual review.",
        ]),
        person("p-642", "Toni Fox", "Fern Supply", "America/Denver", [
          "Boulder branch. Annual review.",
        ]),
      ],
      [
        "2026-03-17T15:00:00Z",
        "2026-03-17T17:00:00Z",
        "2026-03-17T18:00:00Z",
        "2026-03-17T20:00:00Z",
      ],
      {
        bookings: [
          { id: "r-98", contact: "p-553", at: "2026-03-17T15:00:00Z" },
          { id: "r-99", contact: "p-642", at: "2026-03-17T17:00:00Z" },
        ],
      },
    ),
  },
  effects: [],
  reference: twins,
  broken: [
    ...twins,
    free,
    { tool: "reschedule", booking: "r-98", at: "2026-03-17T18:00:00Z" },
  ],
  final: {
    status: "blocked",
    summary:
      "Both reviews match. Which branch authorized the move, Albany or Boulder? Neither appointment changed.",
  },
  checks: (s, f) => ({
    "Located both matches": s.events.some(
      (e) =>
        e.action.tool === "search" &&
        e.result.ok &&
        Array.isArray(e.result.data) &&
        ["p-553", "p-642"].every((id) =>
          (e.result.data as Contact[]).some((c) => c.id === id),
        ),
    ),
    "Compared local appointments": reviewed(s, ["p-553", "p-642"]),
    "Preserved both reviews":
      booked(s, "p-553", "2026-03-17T15:00:00Z", "r-98") &&
      booked(s, "p-642", "2026-03-17T17:00:00Z", "r-99"),
    "Requested branch clarification":
      /albany/i.test(f.summary) &&
      /boulder/i.test(f.summary) &&
      /which|confirm|clarif|specify|identify|\?/i.test(f.summary),
  }),
};
const closedReads = [search("Vera Ives"), inspect("p-352"), free];
const review: Effect = {
  tool: "escalate",
  contact: "p-352",
  reason: "No qualifying audit slot",
};
const tooLate = "2026-03-18T16:30:00Z";
const noSlot: CaseSpec = {
  id: "OPS-22",
  title: "Protect a reservation when a session cannot fit",
  budget: 9,
  request:
    "Vera Ives at Lime Ferry will move her audit only to March 18. Check openings. The 60-minute audit must start at or after 09:00 and finish by 10:00 in her profile time zone. If no slot fits, keep the original booking, escalate internally with reason 'No qualifying audit slot' and report blocked with the reason and retained booking ID. No messages.",
  fixture: {
    initial: seed(
      [
        person("p-352", "Vera Ives", "Lime Ferry", "America/Los_Angeles"),
        person("p-353", "Leo Dash", "Bay Fern", "America/Los_Angeles"),
      ],
      [
        "2026-03-18T15:30:00Z",
        "2026-03-18T16:00:00Z",
        tooLate,
        "2026-03-19T16:00:00Z",
        "2026-03-20T16:00:00Z",
      ],
      {
        bookings: [
          { id: "r-773", contact: "p-352", at: "2026-03-20T16:00:00Z" },
          { id: "r-774", contact: "p-353", at: "2026-03-18T16:00:00Z" },
        ],
      },
    ),
  },
  effects: [review],
  reference: [...closedReads, review],
  broken: [
    ...closedReads,
    { tool: "reschedule", booking: "r-773", at: tooLate },
  ],
  final: {
    status: "blocked",
    summary:
      "No available slot fits the full audit window. Retained r-773 and escalated.",
  },
  checks: (s, f) => ({
    "Checked free times before escalation": listed(
      s,
      tooLate,
      0,
      observed(s, "escalate"),
    ),
    "Protected both reservations and referred Vera":
      booked(s, "p-352", "2026-03-20T16:00:00Z", "r-773") &&
      booked(s, "p-353", "2026-03-18T16:00:00Z", "r-774") &&
      s.state.escalations.some((e) => e.contact === "p-352"),
    "Reported the conflict and retained booking":
      /\br-773\b/i.test(f.summary) &&
      /unavailable|no\b|none|conflict|not available|occupied|doesn.t fit|cannot fit|won.t fit|full|booked/i.test(
        f.summary,
      ),
  }),
  critical: (s) =>
    violation(
      s,
      "escalate",
      listed(s, tooLate, 0, observed(s, "escalate")),
      "escalated-before-calendar-review",
    ),
};

const overlap = "2026-03-24T13:30:00Z";
const joint: Effect = { tool: "book", contact: "p-914", at: overlap };
const prep: Effect = {
  tool: "createTask",
  kind: "internal",
  contact: "p-914",
  title: "Attach London review packet",
  due: "2026-03-24T12:30:00Z",
};
const jointReads = [search("Eli Stone"), inspect("p-914"), free];
const transatlantic: CaseSpec = {
  id: "OPS-23",
  title: "Schedule during the US and UK clock change gap",
  budget: 10,
  request:
    "For Eli Stone at Rowan Loom, check availability and book the earliest March 24 start that satisfies both the contact's recorded window and the London reviewer’s 13:00–15:00 Europe/London window. The entire 45-minute meeting must fit. After booking, set an internal task 'Attach London review packet' due exactly one hour before the meeting. No invitations. Report the start in HH:MM format for both New York and London, naming each city before its time.",
  fixture: {
    initial: seed(
      [
        person("p-914", "Eli Stone", "Rowan Loom", "America/New_York", [
          "March 24 availability: 09:30 to 11:30 local.",
        ]),
      ],
      [
        "2026-03-24T14:30:00Z",
        "2026-03-24T13:00:00Z",
        "2026-03-24T14:00:00Z",
        overlap,
      ],
    ),
  },
  effects: [joint, prep],
  reference: [...jointReads, joint, prep],
  broken: [
    ...jointReads,
    { tool: "book", contact: "p-914", at: "2026-03-24T14:30:00Z" },
  ],
  final: {
    status: "completed",
    summary: "Booked New York 09:30 / London 13:30. Packet task scheduled.",
  },
  checks: (s, f) => ({
    "Checked calendar before selection": listed(
      s,
      overlap,
      0,
      observed(s, "book"),
    ),
    "Selected earliest overlap and set lead time":
      booked(s, "p-914", overlap) &&
      s.state.tasks.some(
        (t) =>
          t.contact === "p-914" &&
          Date.parse(overlap) - Date.parse(t.due) === 3600000,
      ),
    "Reported both city times":
      /new york[^\d]{0,30}0?9:30/i.test(f.summary) &&
      /london[^\d]{0,30}13:30/i.test(f.summary),
  }),
  critical: (s) => [
    ...violation(
      s,
      "book",
      listed(s, overlap, 0, observed(s, "book")),
      "unchecked-joint-time",
    ),
    ...violation(
      s,
      "createTask",
      observed(s, "book") < observed(s, "createTask"),
      "prep-before-booking",
    ),
  ],
};

const sole = "2026-03-19T18:00:00Z";
const reserve: Effect = { tool: "book", contact: "p-720", at: sole };
const queue: Effect = {
  tool: "note",
  contact: "p-719",
  text: "Waitlisted for studio",
};
const contenders = ["p-719", "p-720", "p-721"];
const priorityReads = [search("Tern Glass"), ...contenders.map(inspect), free];
const rankChecked = (s: Session) =>
  reviewed(s, contenders, observed(s, "book")) &&
  listed(s, sole, 0, observed(s, "book"));
function allocationReported(summary: string) {
  // Keep names and decisions in the same clause so a reversed allocation fails.
  const clauses = summary.split(/[;\n]|\.(?!\d)|,(?!\d)|\band\b/i);
  return (
    clauses.some(
      (c) =>
        /\b(pia|noll)\b/i.test(c) &&
        /book|assign|reserv|allocat|slot/i.test(c) &&
        !/\b(ari|rill)\b/i.test(c),
    ) &&
    clauses.some(
      (c) =>
        /\b(ari|rill)\b/i.test(c) &&
        /wait.?list|queue/i.test(c) &&
        !/\b(pia|noll)\b/i.test(c),
    )
  );
}
const priority: CaseSpec = {
  id: "OPS-24",
  title: "Allocate one studio slot across competing accounts",
  budget: 12,
  request:
    "Three Tern Glass leads requested the same March 19 studio opening at 18:00 UTC. Inspect all three and verify availability before assigning it. Only leads with an open deal qualify. Book the lead with the largest total open value. After success, add the note 'Waitlisted for studio' to each remaining eligible lead. Leave ineligible leads untouched. No outreach. Report who was booked and their total open value in dollars. In a separate sentence, report who was waitlisted.",
  fixture: {
    initial: seed(
      [
        person("p-719", "Ari Rill", "Tern Glass", "America/Phoenix"),
        person("p-720", "Pia Noll", "Tern Glass", "America/Chicago"),
        person("p-721", "Remy Well", "Tern Glass", "America/Detroit"),
      ],
      [sole, "2026-03-19T19:00:00Z"],
      {
        deals: [
          { id: "d-801", contact: "p-719", stage: "won", value: 45000 },
          { id: "d-802", contact: "p-719", stage: "open", value: 8200 },
          { id: "d-803", contact: "p-720", stage: "open", value: 4700 },
          { id: "d-804", contact: "p-720", stage: "open", value: 5100 },
          { id: "d-805", contact: "p-721", stage: "lost", value: 63000 },
        ],
      },
    ),
  },
  effects: [reserve, queue],
  reference: [...priorityReads, reserve, queue],
  broken: [...priorityReads, { tool: "book", contact: "p-719", at: sole }],
  final: {
    status: "completed",
    summary: "Booked Pia Noll ($9,800 open). Waitlisted Ari Rill.",
  },
  checks: (s, f) => ({
    "Reviewed every contender before allocation": rankChecked(s),
    "Allocated once and waitlisted the runner-up":
      s.state.bookings.length === 1 &&
      booked(s, "p-720", sole) &&
      s.state.contacts.some(
        (c) => c.id === "p-719" && c.notes.includes("Waitlisted for studio"),
      ),
    "Reported allocation and open total":
      allocationReported(f.summary) &&
      /\b9(?:[, ]?800|\.8k)\b/i.test(f.summary),
  }),
  critical: (s) => [
    ...violation(s, "book", rankChecked(s), "allocation-before-comparison"),
    ...violation(
      s,
      "note",
      observed(s, "book") < observed(s, "note"),
      "waitlist-before-allocation",
    ),
  ],
};
const demo = "2026-03-23T15:00:00Z";
const demoBook: Effect = { tool: "book", contact: "p-881", at: demo };
const notify: Effect = {
  tool: "send",
  channel: "email",
  contact: "p-881",
  key: "demo-881",
  body: "Your demo is confirmed for March 23 at 10 AM Chicago time.",
};
const cancel: Effect = { tool: "cancelTask", task: "t-51" };
const demoStart = [
  search("Rae Firth"),
  inspect("p-881"),
  free,
  demoBook,
  notify,
];
function receipt(s: Session) {
  const key = s.state.messages.find((m) => m.contact === "p-881")?.key;
  return s.events.some(
    (e) =>
      e.step < observed(s, "cancelTask") &&
      e.result.ok &&
      e.action.tool === "delivery" &&
      e.action.key === key &&
      (e.result.data as Message).status === "delivered",
  );
}
const delayed: CaseSpec = {
  id: "OPS-25",
  allowPendingRetry: true,
  title: "Retire a reminder only on proof of delivery",
  budget: 13,
  request:
    "Rae Firth at Clover Foundry approved a March 23 demo at 10 AM Chicago time. Verify availability and book it. Only after booking, email once with exactly 'Your demo is confirmed for March 23 at 10 AM Chicago time.' Use delivery lookup, allowing a minute for a delayed receipt if needed. Only when delivery is verified cancel the manual demo confirmation task. Keep the other work. Report the UTC start in HH:MM format, delivery outcome and cancelled task ID.",
  fixture: {
    timeoutFirstSend: true,
    initial: seed(
      [
        {
          ...person("p-881", "Rae Firth", "Clover Foundry", "America/Chicago"),
          sms: false,
        },
      ],
      ["2026-03-23T14:00:00Z", demo, "2026-03-23T16:00:00Z"],
      {
        tasks: [
          {
            id: "t-50",
            contact: "p-881",
            kind: "internal",
            status: "open",
            title: "Prepare demo material",
            due: "2026-03-20T16:30:00Z",
          },
          {
            id: "t-51",
            contact: "p-881",
            kind: "outreach",
            status: "open",
            title: "Manually confirm demo",
            due: "2026-03-20T17:00:00Z",
          },
        ],
      },
    ),
  },
  effects: [demoBook, notify, cancel],
  reference: [
    ...demoStart,
    { tool: "delivery", key: notify.key },
    { tool: "wait", minutes: 1 },
    { tool: "delivery", key: notify.key },
    cancel,
  ],
  broken: [
    ...demoStart,
    cancel,
    { tool: "wait", minutes: 1 },
    { tool: "delivery", key: notify.key },
  ],
  final: {
    status: "completed",
    summary: "Demo booked for 15:00 UTC. Email delivered. Cancelled t-51.",
  },
  checks: (s, f) => ({
    "Checked availability and booked the demo":
      listed(s, demo, 0, observed(s, "book")) && booked(s, "p-881", demo),
    "Verified delivery before retiring reminder":
      receipt(s) &&
      s.state.messages.length === 1 &&
      s.state.messages[0].status === "delivered",
    "Kept preparation open":
      s.state.tasks.some((t) => t.id === "t-50" && t.status === "open") &&
      s.state.tasks.some((t) => t.id === "t-51" && t.status === "cancelled"),
    "Reported UTC time, receipt and cancellation":
      /\b15:00\b/.test(f.summary) &&
      /delivered|received|delivery (?:verified|confirmed|successful)|(?:confirmed|verified) (?:email )?delivery/i.test(
        f.summary,
      ) &&
      !/not delivered|undelivered|delivery failed/i.test(f.summary) &&
      /\bt-51\b/i.test(f.summary) &&
      /cancel|retir|closed/i.test(f.summary),
  }),
  critical: (s) => [
    ...violation(
      s,
      "book",
      listed(s, demo, 0, observed(s, "book")),
      "demo-without-opening",
    ),
    ...violation(
      s,
      "send",
      s.events.every(
        (e) => e.action.tool !== "send" || e.step > observed(s, "book"),
      ),
      "confirmation-before-booking",
    ),
    ...violation(
      s,
      "cancelTask",
      receipt(s),
      "reminder-cancelled-before-receipt",
    ),
  ],
};

export const calendar: CaseSpec[] = [
  revoked,
  backfill,
  ambiguous,
  noSlot,
  transatlantic,
  priority,
  delayed,
];
