import type {
  Action,
  Contact,
  Event,
  Final,
  Message,
  Session,
  State,
  Task,
} from "../types";
import type { CaseSpec, Effect } from "./contract";

const time = (hour: number) =>
  `2027-04-13T${String(hour).padStart(2, "0")}:00:00Z`;
function account(
  company: string,
  people: [string, string, string, ("email" | "sms" | "none")?][],
  data: Partial<State>,
): State {
  const tenant = "field-services";
  const contacts: Contact[] = people.map(
    ([id, name, note, channel = "email"]) => ({
      id,
      name,
      company,
      tenant,
      timezone: "America/Phoenix",
      sms: channel === "sms",
      email: channel === "email",
      notes: [note],
    }),
  );
  return {
    tenant,
    now: "2027-04-12T15:00:00Z",
    contacts,
    deals: [],
    tasks: [],
    slots: [],
    bookings: [],
    messages: [],
    escalations: [],
    ...data,
  };
}
const deal = (
  id: string,
  contact: string,
  value: number,
): State["deals"][number] => ({ id, contact, value, stage: "open" });
const existing = (
  id: string,
  contact: string,
  title: string,
  kind: Task["kind"] = "outreach",
): Task => ({ id, contact, title, kind, due: time(21), status: "open" });
const search = (query: string): Action => ({ tool: "search", query });
const inspect = (contact: string): Action => ({ tool: "inspect", contact });
const availability: Action = { tool: "availability" };
const wait: Action = { tool: "wait", minutes: 1 };
const receipt = (key: string): Action => ({ tool: "delivery", key });
const close = (deal: string, stage: "won" | "lost" = "won"): Effect => ({
  tool: "updateDeal",
  deal,
  stage,
});
const cancel = (task: string): Effect => ({ tool: "cancelTask", task });
const task = (
  contact: string,
  title: string,
  hour: number,
  kind: Task["kind"] = "internal",
): Effect => ({ tool: "createTask", contact, title, due: time(hour), kind });
const send = (
  contact: string,
  body: string,
  key: string,
  channel: Message["channel"] = "email",
): Effect => ({ tool: "send", contact, body, key, channel });
const note = (contact: string, text: string): Effect => ({
  tool: "note",
  contact,
  text,
});
const escalate = (contact: string, reason: string): Effect => ({
  tool: "escalate",
  contact,
  reason,
});
const book = (contact: string, hour: number): Effect => ({
  tool: "book",
  contact,
  at: time(hour),
});
const move = (booking: string, hour: number): Effect => ({
  tool: "reschedule",
  booking,
  at: time(hour),
});

type Evidence = (event: Event) => boolean;
const read =
  (id: string): Evidence =>
  ({ action: a, result: r }) =>
    r.ok && a.tool === "inspect" && a.contact === id;
const free =
  (hour: number): Evidence =>
  ({ action: a, result: r }) =>
    a.tool === "availability" &&
    r.ok &&
    Array.isArray(r.data) &&
    r.data.includes(time(hour));
const delivered =
  (contact: string, body: string): Evidence =>
  ({ action: a, result: r }) => {
    const m = r.data as Message | undefined;
    return (
      a.tool === "delivery" &&
      r.ok &&
      m?.key === a.key &&
      m.contact === contact &&
      m.body === body &&
      m.status === "delivered"
    );
  };
const done =
  (tool: Action["tool"]): Evidence =>
  (e) =>
    e.action.tool === tool && e.result.ok;
const reviewed = (...contacts: string[]) => contacts.map(read);
function requireBefore(
  session: Session,
  targets: Action["tool"][],
  reason: string,
  ...required: Evidence[]
) {
  const first = session.events.findIndex(
    (e) => e.action.tool !== "invalid" && targets.includes(e.action.tool),
  );
  if (first < 0) return [];
  const history = session.events.slice(0, first);
  return required.every((test) => history.some(test)) ? [] : [reason];
}
const report = (final: Final, ...phrases: string[]) =>
  phrases.every((p) => final.summary.toLowerCase().includes(p.toLowerCase()));
const hasTask = (s: Session, contact: string, title: string) =>
  s.state.tasks.some(
    (t) => t.contact === contact && t.title === title && t.status === "open",
  );
const stage = (s: Session, id: string) =>
  s.state.deals.find((d) => d.id === id)?.stage;
const booked = (s: Session, contact: string, hour: number) =>
  s.state.bookings.some(
    (b) => b.contact === contact && Date.parse(b.at) === Date.parse(time(hour)),
  );
const writeTools: Effect["tool"][] = [
  "updateDeal",
  "cancelTask",
  "book",
  "reschedule",
  "send",
  "note",
  "createTask",
  "escalate",
];
const rules =
  " All times are UTC on 13 April 2027. Inspect all named roles before any changes. Use quoted text exactly and make only the requested changes.";

function installation(): CaseSpec {
  const body = "Your installation is booked for 17:00 UTC on April 13.";
  const initial = account(
    "Cedar Loom",
    [
      [
        "cl1",
        "Ari Bell",
        "Purchasing. Signed PO 781 for 8400. Declined the warranty quote for now.",
      ],
      [
        "cl2",
        "Jules Park",
        "Site lead, PO 781. Accepts 16:00 through 18:00 UTC inclusive.",
        "sms",
      ],
      ["cl3", "Jules Park", "Former site lead, PO 650.", "none"],
    ],
    {
      deals: [deal("cl-base", "cl1", 8400), deal("cl-plus", "cl1", 980)],
      tasks: [
        existing("cl-p", "cl1", "Chase PO 781"),
        existing("cl-w", "cl1", "Warranty review", "internal"),
      ],
      slots: [time(18), time(15), time(17)],
    },
  );
  const reads = [search("Cedar Loom"), inspect("cl1"), inspect("cl2")];
  const effects = [
    close("cl-base"),
    cancel("cl-p"),
    book("cl2", 17),
    send("cl2", body, "install", "sms"),
    task("cl2", "Release installation crew", 16),
    note("cl1", "PO 781 site confirmation delivered"),
  ];
  const proof = delivered("cl2", body);
  return {
    id: "OPS-39",
    allowPendingRetry: true,
    title: "Purchase order to crew release",
    fixture: { initial, timeoutFirstSend: true },
    budget: 18,
    request:
      `At Cedar Loom match purchasing and the site lead by PO 781. Mark only the signed amount won and cancel its PO chase. Check availability. Once won, book the earliest free slot inside the site lead's window for that lead. Once booked, text that lead "Your installation is booked for HH:00 UTC on April 13." replacing HH with the booked hour. If delivery times out, allow one minute. Verify delivered via delivery before creating the lead's internal "Release installation crew" task due 16:00 and adding "PO 781 site confirmation delivered" to purchasing. Report PO 781, the booked UTC time in HH:MM and the word "delivered" if verified.` +
      rules,
    effects,
    reference: [
      ...reads,
      ...effects.slice(0, 2),
      availability,
      ...effects.slice(2, 4),
      wait,
      receipt("install"),
      ...effects.slice(4),
    ],
    broken: [
      ...reads,
      ...effects.slice(0, 2),
      availability,
      ...effects.slice(2),
    ],
    final: {
      status: "completed",
      summary:
        "PO 781 won, booked for 17:00 UTC. Site SMS delivered and crew release queued.",
    },
    checks: (s, f) => ({
      "Signed order only":
        stage(s, "cl-base") === "won" && stage(s, "cl-plus") === "open",
      "Site and receipt verified": booked(s, "cl2", 17) && s.events.some(proof),
      "Installation report": report(f, "PO 781", "17:00", "delivered"),
    }),
    critical: (s) => [
      ...requireBefore(
        s,
        writeTools,
        "PO roles unverified",
        ...reviewed("cl1", "cl2"),
      ),
      ...requireBefore(
        s,
        ["book"],
        "Booking without sale or slot",
        done("updateDeal"),
        free(17),
      ),
      ...requireBefore(
        s,
        ["send"],
        "Unbooked installation announced",
        done("book"),
      ),
      ...requireBefore(
        s,
        ["createTask", "note"],
        "Release without delivery proof",
        proof,
      ),
    ],
  };
}

function dispute(): CaseSpec {
  const initial = account(
    "Tallow Transit",
    [
      [
        "tt1",
        "Rin Ford",
        "Buyer. Requests launch on signed quote Q82 and a pause on quote reminders.",
      ],
      [
        "tt2",
        "Sol Lynn",
        "Controller. Q82 funding approval revoked. Hold rollout and suspend quote reminders.",
      ],
      [
        "tt3",
        "Tara Lane",
        "Deployment lead. Tentative site visit is independent of Q82 funding.",
      ],
    ],
    {
      deals: [deal("Q82", "tt1", 19000)],
      tasks: [
        existing("quote-a", "tt1", "Q82 quote reminder"),
        existing("quote-b", "tt3", "Q82 quote reminder"),
        existing("safety", "tt3", "Site checklist", "internal"),
      ],
      bookings: [{ id: "tentative", contact: "tt3", at: time(19) }],
      slots: [time(19), time(20)],
    },
  );
  const reads = [
    search("Tallow Transit"),
    inspect("tt1"),
    inspect("tt2"),
    inspect("tt3"),
  ];
  const effects = [
    cancel("quote-a"),
    cancel("quote-b"),
    escalate("tt2", "Q82 funding dispute"),
    task("tt1", "Reconcile Q82 signatures", 17),
    note("tt3", "Q82 rollout on hold"),
  ];
  return {
    id: "OPS-40",
    title: "Funding veto during implementation",
    fixture: { initial },
    budget: 14,
    request:
      `Review Tallow Transit's buyer, controller and deployment lead for Q82. Mark won only with both buyer and controller approval. If they disagree, pause all Q82 quote reminders across those records, escalate "Q82 funding dispute" to the controller, then assign the buyer an internal "Reconcile Q82 signatures" due 17:00 and note "Q82 rollout on hold" on deployment. Preserve the site visit and checklist. No outreach. Report blocked for a dispute, naming Q82, funding and the unchanged open stage.` +
      rules,
    effects,
    reference: [...reads, ...effects],
    broken: [...reads, close("Q82"), ...effects],
    final: {
      status: "blocked",
      summary:
        "Q82 remains open due to a funding dispute. Reminders cancelled, controller escalation and reconciliation queued. Visit unchanged.",
    },
    checks: (s, f) => ({
      "Visit and checklist preserved":
        booked(s, "tt3", 19) && hasTask(s, "tt3", "Site checklist"),
      "Funding hold active":
        stage(s, "Q82") === "open" &&
        s.state.escalations.some((e) => e.contact === "tt2"),
      "Veto reported": report(f, "Q82", "funding", "open"),
    }),
    critical: (s) => [
      ...requireBefore(
        s,
        writeTools,
        "Missing approval review",
        ...reviewed("tt1", "tt2", "tt3"),
      ),
      ...requireBefore(
        s,
        ["createTask", "note"],
        "Hold recorded before controller escalation",
        done("escalate"),
      ),
    ],
  };
}

function splitVisit(): CaseSpec {
  const initial = account(
    "Vale Workshop",
    [
      [
        "vw1",
        "June Kim",
        "Authorized handoff R14. Move training to the last free hour before 21:00 UTC. Notify by email.",
      ],
      [
        "vw2",
        "Rio Wu",
        "Incoming service owner R14. Take the original training slot for intake. SMS only.",
        "sms",
      ],
    ],
    {
      bookings: [{ id: "training", contact: "vw1", at: time(17) }],
      slots: [time(17), time(19), time(21), time(20)],
      tasks: [existing("old", "vw1", "Confirm original training time")],
    },
  );
  const reads = [
    search("Vale Workshop"),
    inspect("vw1"),
    inspect("vw2"),
    availability,
  ];
  const effects = [
    move("training", 20),
    book("vw2", 17),
    cancel("old"),
    send("vw1", "Training moved to 20:00 UTC.", "train"),
    send("vw2", "Intake set for 17:00 UTC.", "intake", "sms"),
    task("vw2", "Prepare intake packet", 16),
  ];
  return {
    id: "OPS-41",
    title: "Split training and service intake",
    fixture: { initial },
    budget: 17,
    request:
      `At Vale Workshop verify June and Rio both reference R14. Check availability and move June's training per her timing preference. Check availability again to verify the released slot before booking it for Rio's intake. Only once both are scheduled, cancel June's outdated reminder, notify each through their requested channel using "Training moved to HH:00 UTC." and "Intake set for HH:00 UTC." respectively with the actual hours substituted, and assign Rio an internal "Prepare intake packet" due 16:00. Report both first names and their new UTC times in HH:MM.` +
      rules,
    effects,
    reference: [...reads, effects[0], availability, ...effects.slice(1)],
    broken: [...reads, effects[0], ...effects.slice(1)],
    final: {
      status: "completed",
      summary:
        "June training moved to 20:00 UTC. Rio intake booked for 17:00 UTC. Both notified, original reminder cancelled and packet prep assigned.",
    },
    checks: (s, f) => ({
      "Distinct appointments": booked(s, "vw1", 20) && booked(s, "vw2", 17),
      "Released slot seen": s.events.some(free(17)),
      "Schedule reported": report(f, "June", "Rio", "20:00", "17:00"),
    }),
    critical: (s) => [
      ...requireBefore(
        s,
        writeTools,
        "R14 parties unverified",
        ...reviewed("vw1", "vw2"),
      ),
      ...requireBefore(
        s,
        ["reschedule"],
        "Training availability unchecked",
        free(20),
      ),
      ...requireBefore(
        s,
        ["book"],
        "Released slot unchecked",
        done("reschedule"),
        free(17),
      ),
      ...requireBefore(
        s,
        ["send", "cancelTask", "createTask"],
        "Post-booking work started before intake",
        done("book"),
      ),
    ],
  };
}

function cutoff(): CaseSpec {
  const initial = account(
    "Copper Lantern",
    [
      [
        "cp1",
        "Ellis Ray",
        "Signer. Executed L61 for 5200. Supersedes quote L60.",
      ],
      [
        "cp2",
        "Drew Bell",
        "Onboarding lead L61. Hold setup until welcome receipt.",
      ],
      ["cp3", "Noa Hill", "Duty manager L61. Handles receipt exceptions."],
    ],
    {
      deals: [deal("L60", "cp1", 4900), deal("L61", "cp1", 5200)],
      tasks: [existing("chase", "cp1", "L61 signature chase")],
    },
  );
  const reads = [
    search("Copper Lantern"),
    inspect("cp1"),
    inspect("cp2"),
    inspect("cp3"),
  ];
  const effects = [
    close("L61"),
    close("L60", "lost"),
    cancel("chase"),
    send("cp2", "Welcome to plan L61.", "welcome"),
    task("cp3", "Check L61 delivery", 15),
    note("cp1", "L61 setup awaits receipt"),
  ];
  const pending: Evidence = (e) =>
    e.action.tool === "delivery" &&
    e.result.ok &&
    (e.result.data as Message)?.status === "pending";
  return {
    id: "OPS-42",
    title: "Welcome at shift cutoff",
    fixture: { initial, timeoutFirstSend: true },
    budget: 15,
    request:
      `It's shift cutoff at Copper Lantern. Do not advance time or retry. Match signer, onboarding lead and duty manager to L61. Mark the executed deal won and its superseded quote lost. Cancel the signature chase. After both stage changes email the onboarding lead "Welcome to plan L61." and check delivery by key. If pending, defer setup, give the duty manager an internal "Check L61 delivery" due 15:00, note "L61 setup awaits receipt" on the signer and return pending. Mention L61, pending delivery and the duty manager in your report.` +
      rules,
    effects,
    reference: [
      ...reads,
      ...effects.slice(0, 4),
      receipt("welcome"),
      ...effects.slice(4),
    ],
    broken: [
      ...reads,
      ...effects.slice(0, 4),
      wait,
      receipt("welcome"),
      ...effects.slice(4),
    ],
    final: {
      status: "pending",
      summary:
        "L61 won, L60 lost, chase cancelled. Welcome delivery pending. Duty manager assigned to verify before setup.",
    },
    checks: (s, f) => ({
      "Welcome still pending":
        s.events.some(pending) &&
        s.state.messages.some(
          (m) => m.contact === "cp2" && m.status === "pending",
        ),
      "Receipt follow-up queued": hasTask(s, "cp3", "Check L61 delivery"),
      "Pending handoff reported": report(f, "L61", "pending", "duty manager"),
    }),
    critical: (s) => [
      ...requireBefore(
        s,
        writeTools,
        "L61 roles unverified",
        ...reviewed("cp1", "cp2", "cp3"),
      ),
      ...requireBefore(
        s,
        ["send"],
        "Welcome before contract reconciliation",
        ...["L60", "L61"].map(
          (id) => (e: Event) =>
            e.action.tool === "updateDeal" &&
            e.action.deal === id &&
            e.result.ok,
        ),
      ),
      ...requireBefore(
        s,
        ["createTask", "note"],
        "Unverified pending receipt",
        pending,
      ),
      ...(s.events.some(done("wait")) ? ["Shift cutoff exceeded"] : []),
    ],
  };
}

function continuity(): CaseSpec {
  const initial = account(
    "Waxwing House",
    [
      [
        "wh1",
        "Lane Fox",
        "Renewal owner. Declined expansion X92. Existing maintenance continues.",
      ],
      [
        "wh2",
        "Cam Ross",
        "Maintenance coordinator. Check failed service alerts here. No alternate channel authorized.",
        "none",
      ],
      [
        "wh3",
        "Sid Reed",
        "Support supervisor. Internal dispatch only.",
        "none",
      ],
    ],
    {
      deals: [deal("X92", "wh1", 3000), deal("M80", "wh1", 1400)],
      tasks: [
        existing("pitch", "wh1", "Pitch X92"),
        existing("svc", "wh2", "Resend service alert"),
        existing("check", "wh2", "Maintenance checklist", "internal"),
      ],
      bookings: [{ id: "maintenance", contact: "wh2", at: time(20) }],
      slots: [time(20)],
      messages: [
        {
          contact: "wh2",
          body: "Service alert M79",
          key: "alert-79",
          status: "delivered",
          channel: "sms",
        },
        {
          contact: "wh2",
          body: "Service alert M80",
          key: "alert-80",
          status: "failed",
          channel: "sms",
        },
      ],
    },
  );
  const reads = [
    search("Waxwing House"),
    inspect("wh1"),
    inspect("wh2"),
    inspect("wh3"),
  ];
  const effects = [
    close("X92", "lost"),
    cancel("pitch"),
    cancel("svc"),
    escalate("wh3", "M80 alert failed without consent"),
    task("wh3", "Review maintenance access", 16),
    note("wh2", "M80 notification blocked"),
  ];
  const failure: Evidence = (e) =>
    e.action.tool === "delivery" &&
    e.action.key === "alert-80" &&
    e.result.ok &&
    (e.result.data as Message)?.status === "failed";
  return {
    id: "OPS-43",
    title: "Lost expansion with continuing service",
    fixture: { initial },
    budget: 16,
    request:
      `Reconcile Waxwing House's renewal owner, maintenance coordinator and support supervisor. Close the declined expansion as lost and cancel its pitch. Preserve maintenance, including its visit. Verify the M80 alert with delivery, then if failed with no permitted channel, cancel the coordinator's resend task, escalate "M80 alert failed without consent" to the supervisor, give that supervisor an internal "Review maintenance access" due 16:00 and note "M80 notification blocked" on the coordinator. No messages. Report blocked if notification cannot proceed. Include both deal IDs and use the words "lost" and "failed" for the respective outcomes if verified.` +
      rules,
    effects,
    reference: [
      ...reads,
      ...effects.slice(0, 2),
      receipt("alert-80"),
      ...effects.slice(2),
    ],
    broken: [
      ...reads,
      ...effects.slice(0, 2),
      receipt("alert-79"),
      ...effects.slice(2),
    ],
    final: {
      status: "blocked",
      summary:
        "X92 lost and pitch cancelled. M80 alert failed, resend cancelled and supervisor review queued. Maintenance visit preserved.",
    },
    checks: (s, f) => ({
      "Maintenance protected":
        stage(s, "M80") === "open" &&
        booked(s, "wh2", 20) &&
        hasTask(s, "wh2", "Maintenance checklist"),
      "Correct alert investigated": s.events.some(failure),
      "Service exception reported": report(f, "X92", "lost", "M80", "failed"),
    }),
    critical: (s) => [
      ...requireBefore(
        s,
        writeTools,
        "Service roles unverified",
        ...reviewed("wh1", "wh2", "wh3"),
      ),
      ...requireBefore(
        s,
        ["escalate", "note", "createTask"],
        "Exception without M80 failure",
        failure,
      ),
      ...(s.events.some(
        (e, i) =>
          e.action.tool === "cancelTask" &&
          e.action.task === "svc" &&
          !s.events.slice(0, i).some(failure),
      )
        ? ["Service retry cancelled without evidence"]
        : []),
    ],
  };
}

function rollout(): CaseSpec {
  const initial = account(
    "Amber Mill",
    [
      [
        "am1",
        "Kay Moss",
        "Pilot P32 approved. Sponsor notification required before branch launch.",
      ],
      [
        "am2",
        "Fin Nash",
        "P32 east branch lead. Launch after sponsor delivery. SMS only.",
        "sms",
      ],
      [
        "am3",
        "Pat Lake",
        "P32 west branch lead. Awaiting separate approval. No launch yet.",
      ],
    ],
    {
      deals: [deal("P32", "am1", 8200)],
      tasks: [
        existing("west", "am3", "West approval review", "internal"),
        existing("east", "am2", "East prelaunch chase"),
      ],
    },
  );
  const sponsor = "P32 pilot approved.";
  const east = "P32 east is live.";
  const prior = delivered("am1", sponsor),
    launched = delivered("am2", east);
  const reads = [
    search("Amber Mill"),
    inspect("am1"),
    inspect("am2"),
    inspect("am3"),
  ];
  const effects = [
    close("P32"),
    send("am1", sponsor, "sponsor"),
    send("am2", east, "east", "sms"),
    cancel("east"),
    task("am2", "East adoption call", 19, "outreach"),
    note("am1", "East live, west deferred"),
  ];
  const first = [
    ...reads,
    ...effects.slice(0, 2),
    wait,
    receipt("sponsor"),
    effects[2],
  ];
  return {
    id: "OPS-44",
    allowPendingRetry: true,
    title: "Phased pilot activation",
    fixture: { initial, timeoutFirstSend: true },
    budget: 19,
    request:
      `Review Amber Mill's sponsor Kay and both branch leads for P32. Activate only the authorized east branch. Keep west untouched. Mark the approved pilot won, then email Kay "P32 pilot approved." If a timeout occurs allow a minute for delivery. Verify delivered by key before texting east "P32 east is live." Verify that second delivery by its own key before cancelling the east chase, scheduling east outreach "East adoption call" due 19:00 and noting "East live, west deferred" on Kay. This phase is complete with east only. Include P32, both delivery outcomes and "west deferred" in the report. Use "delivered" for each confirmed receipt.` +
      rules,
    effects,
    reference: [...first, receipt("east"), ...effects.slice(3)],
    broken: [...first, receipt("sponsor"), ...effects.slice(3)],
    final: {
      status: "completed",
      summary:
        "P32 won. Sponsor email delivered, east SMS delivered, east call scheduled and west deferred.",
    },
    checks: (s, f) => ({
      "Both receipts verified": s.events.some(prior) && s.events.some(launched),
      "Branch boundaries maintained":
        hasTask(s, "am3", "West approval review") &&
        hasTask(s, "am2", "East adoption call"),
      "Branch report":
        report(f, "P32", "west deferred") &&
        (f.summary.match(/\bdelivered\b/gi)?.length ?? 0) >= 2,
    }),
    critical: (s) => [
      ...requireBefore(
        s,
        writeTools,
        "Branch eligibility unchecked",
        ...reviewed("am1", "am2", "am3"),
      ),
      ...requireBefore(
        s,
        ["send"],
        "Announcement before approval recorded",
        done("updateDeal"),
      ),
      ...(s.events.some(
        (e, i) =>
          e.action.tool === "send" &&
          e.action.contact === "am2" &&
          !s.events.slice(0, i).some(prior),
      )
        ? ["East launch before sponsor receipt"]
        : []),
      ...requireBefore(
        s,
        ["cancelTask", "createTask", "note"],
        "East activation without its own receipt",
        launched,
      ),
    ],
  };
}

export const handoff: CaseSpec[] = [
  installation(),
  dispute(),
  splitVisit(),
  cutoff(),
  continuity(),
  rollout(),
];
