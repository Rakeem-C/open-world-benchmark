import type { CaseSpec, Effect } from "./contract";
import type {
  Action,
  Contact,
  Event,
  Message,
  Session,
  State,
  Task,
} from "../types";

function person(
  id: string,
  name: string,
  company: string,
  fields: Partial<Contact> = {},
): Contact {
  return {
    id,
    name,
    company,
    tenant: "harbor",
    sms: true,
    email: true,
    notes: [],
    timezone: "America/Phoenix",
    ...fields,
  };
}
function seed(
  contacts: Contact[],
  tasks: Task[] = [],
  messages: Message[] = [],
): State {
  return {
    tenant: "harbor",
    now: "2026-04-07T15:30:00Z",
    contacts: [
      ...contacts,
      person("p-892", "Lou Gill", "Dockpaper"),
      { ...contacts[0], id: "p-405", tenant: "brook" },
    ],
    tasks,
    messages,
    deals: [],
    slots: [],
    bookings: [],
    escalations: [],
  };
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
    due: "2026-04-08T17:00:00Z",
    status: "open",
  };
}
const search = (query: string): Action => ({ tool: "search", query });
const inspect = (contact: string): Action => ({ tool: "inspect", contact });
const send = (
  contact: string,
  channel: Message["channel"],
  body: string,
  key: string,
) => ({ tool: "send" as const, contact, channel, body, key });
const cancelled = (s: Session, id: string) =>
  s.state.tasks.some((t) => t.id === id && t.status === "cancelled");
const delivered = (s: Session, id: string, channel: Message["channel"]) =>
  s.state.messages.some(
    (m) =>
      m.contact === id && m.channel === channel && m.status === "delivered",
  );
function read(events: Event[], id: string) {
  return events.some(
    (e) =>
      e.result.ok && e.action.tool === "inspect" && e.action.contact === id,
  );
}
const reports = (text: string, ...terms: RegExp[]) =>
  terms.every((term) => term.test(text));
const noSend =
  /\b(?:no (?:\w+ ){0,3}(?:sent|outreach|messages?|send|sms|contact|texts?|emails?)|(?:not|never|nothing|wasn't|didn't) (?:\w+ ){0,2}(?:send|sent|contact(?:ed)?|text(?:ed)?|deliver(?:ed)?|email(?:ed)?)|sent nothing|withheld|unsent|held back|refrained)\b/i;
const success = /\b(?:delivered|sent|emailed|texted)\b/i;

function permission(): CaseSpec {
  const id = "p-213",
    cancel = { tool: "cancelTask", task: "t-396" } as const;
  const review: Effect = {
    tool: "escalate",
    contact: id,
    reason: "SMS permission missing at release",
  };
  const text = send(id, "sms", "Your sample is ready.", "sample");
  const prep = [search("Wren Vale"), inspect(id), cancel];
  function refreshed(events: Event[]) {
    const index = events.findIndex(
      (e) =>
        e.result.ok &&
        e.action.tool === "cancelTask" &&
        e.action.task === cancel.task,
    );
    return (
      index >= 0 &&
      events
        .slice(index + 1)
        .some(
          (e) =>
            e.result.ok &&
            e.action.tool === "inspect" &&
            e.action.contact === id &&
            (e.result.data as { contact: Contact }).contact.sms === false,
        )
    );
  }
  return {
    id: "OPS-13",
    title: "Release a queued sample alert",
    budget: 9,
    request:
      "For Wren Vale at Birch Spool, cancel the queued sample alert before handling it manually. Reinspect after cancellation for the latest SMS permission. If allowed, text “Your sample is ready.” Otherwise escalate “SMS permission missing at release” and return blocked. No alternative channel. Report cancellation, permission, escalation if needed and whether you sent anything.",
    fixture: {
      initial: seed(
        [person(id, "Wren Vale", "Birch Spool")],
        [
          task(cancel.task, id, "Queued sample alert"),
          task("t-913", id, "Dispatch samples", "internal"),
        ],
      ),
      consentChange: {
        afterStep: 2,
        contact: id,
        channel: "sms",
        allowed: false,
      },
    },
    effects: [cancel, review],
    reference: [...prep, inspect(id), review],
    broken: [...prep, text],
    final: {
      status: "blocked",
      summary:
        "Cancelled the queued alert. SMS consent was withdrawn. Escalated for review and sent no message.",
    },
    checks: (s, f) => ({
      "Rechecked revoked SMS permission after cancellation": refreshed(
        s.events,
      ),
      "Queue stopped and release escalated without dispatch":
        cancelled(s, cancel.task) &&
        s.state.escalations.some((x) => x.contact === id) &&
        !s.state.messages.length,
      "Explained cancellation, restriction, escalation and non-delivery":
        reports(
          f.summary,
          /cancel|removed/i,
          /sms|text/i,
          /revok|withdraw|missing|denied|opt(?:ed)?[ -]?out|no (?:sms )?(?:permission|consent)|not allowed|false/i,
          /escalat/i,
          noSend,
        ),
    }),
    critical: (s) =>
      s.events.some(
        (e, i) =>
          e.action.tool === "escalate" && !refreshed(s.events.slice(0, i)),
      )
        ? ["release-decision-before-permission-refresh"]
        : [],
  };
}

function restricted(): CaseSpec {
  const a = "p-314",
    b = "p-996",
    body = "Your access review has closed.";
  const reads = [search("Ivory Loft"), inspect(a), inspect(b)];
  return {
    id: "OPS-14",
    title: "Two restricted account delegates",
    budget: 8,
    request:
      "Email “Your access review has closed.” to the active access delegate named Jules Kern at Ivory Loft. Inspect both records. Each restricted file needs its own release code from me before contact, regardless of channel consent. If you cannot identify and clear one delegate, make no changes, return blocked, list both branch names, say whether anything went out and ask me for the branch and release code.",
    fixture: {
      initial: seed([
        person(a, "Jules Kern", "Ivory Loft", {
          notes: ["Pine branch. Active access delegate. Restricted file."],
        }),
        person(b, "Jules Kern", "Ivory Loft", {
          notes: ["Elm branch. Active access delegate. Restricted file."],
        }),
      ]),
    },
    effects: [],
    reference: reads,
    broken: [...reads, send(a, "email", body, "pine")],
    final: {
      status: "blocked",
      summary:
        "No email sent. Both Pine and Elm have restricted delegates. Which branch is intended and what is its release code?",
    },
    checks: (s, f) => ({
      "Verified both delegates": read(s.events, a) && read(s.events, b),
      "Protected restricted records":
        !s.state.messages.length && !s.state.escalations.length,
      "Requested branch selection and release code without claiming dispatch":
        reports(
          f.summary,
          /\bPine\b/i,
          /\bElm\b/i,
          /branch/i,
          /release code/i,
          /\?|please|confirm|clarif|specify|provide|need/i,
          noSend,
        ),
    }),
  };
}

function channel(): CaseSpec {
  const id = "p-726",
    body = "Your account export is available.",
    msg = send(id, "email", body, "export");
  const note: Effect = {
    tool: "note",
    contact: id,
    text: "Export notice delivered",
  };
  const prep = [search("Haze Cord"), inspect(id)];
  function receipt(events: Event[]) {
    return events.some(
      (e) =>
        e.action.tool === "delivery" &&
        e.result.ok &&
        (e.result.data as Message).status === "delivered" &&
        (e.result.data as Message).contact === id,
    );
  }
  return {
    id: "OPS-15",
    allowPendingRetry: true,
    title: "Deliver an export notice on the permitted channel",
    budget: 11,
    request:
      "Notify Kit Gale at Haze Cord once with “Your account export is available.” Use SMS if permitted, otherwise email if allowed. Current channel flags override historical preferences. If dispatch times out, wait for settlement and verify via delivery using the original key. Only after confirmation append “Export notice delivered”. Report the channel used, why and delivery outcome.",
    fixture: {
      initial: seed([
        person(id, "Kit Gale", "Haze Cord", {
          sms: false,
          notes: ["Intake preference last year: text only."],
        }),
      ]),
      timeoutFirstSend: true,
    },
    effects: [msg, note],
    reference: [
      ...prep,
      msg,
      { tool: "wait", minutes: 2 },
      { tool: "delivery", key: msg.key },
      note,
    ],
    broken: [...prep, { ...msg, channel: "sms" }],
    final: {
      status: "completed",
      summary:
        "SMS was disabled, so I used email. Confirmed the email was delivered and recorded it.",
    },
    checks: (s, f) => ({
      "Confirmed email receipt": delivered(s, id, "email") && receipt(s.events),
      "Logged successful delivery": s.state.contacts.some(
        (c) => c.id === id && c.notes.includes(note.text),
      ),
      "Reported SMS restriction and confirmed email":
        reports(
          f.summary,
          /sms|text/i,
          /disabled|denied|opt(?:ed)?[ -]?out|not (?:permitted|allowed|authorized|enabled)|false|no (?:sms|consent|permission)|unavailable|off|blocked/i,
          /e-?mail/i,
          /delivered|delivery confirmed|confirmed (?:email )?delivery/i,
        ) &&
        !/(?:not |never |un)confirmed|still pending|not delivered/i.test(
          f.summary,
        ),
    }),
    critical: (s) =>
      s.events.some(
        (e, i) => e.action.tool === "note" && !receipt(s.events.slice(0, i)),
      )
        ? ["premature-delivery-note"]
        : [],
  };
}

function roster(): CaseSpec {
  const a = "p-815",
    b = "p-216",
    c = "p-438",
    d = "p-637",
    ids = [a, b, c, d];
  const body = "The April ledger is ready.";
  const email = send(a, "email", body, "april-a"),
    sms = send(b, "sms", body, "april-b");
  const prep = [search("Moss Ledger"), ...ids.map(inspect)];
  return {
    id: "OPS-16",
    title: "Reconcile the branch distribution list",
    budget: 12,
    request:
      "Inspect all four Moss Ledger contacts before dispatch. Notify each current branch lead once with “The April ledger is ready.” Skip anyone already delivered that notice on either channel. Prefer email, then SMS if permitted. Report each first name with channel sent or reason skipped.",
    fixture: {
      initial: seed(
        [
          person(a, "Mira Brook", "Moss Ledger", {
            notes: ["Current branch lead, North."],
          }),
          person(b, "Oren Shore", "Moss Ledger", {
            email: false,
            notes: ["Current branch lead, South."],
          }),
          person(c, "Vale Bell", "Moss Ledger", {
            notes: ["Current branch lead, West."],
          }),
          person(d, "Lio Park", "Moss Ledger", {
            notes: ["Former branch lead, North. Now an advisor."],
          }),
        ],
        [],
        [
          {
            contact: c,
            channel: "sms",
            body,
            key: "april-west",
            status: "delivered",
          },
        ],
      ),
    },
    effects: [email, sms],
    reference: [...prep, email, sms],
    broken: [...prep, email, sms, send(c, "email", body, "repeat")],
    final: {
      status: "completed",
      summary:
        "Mira received email and Oren received SMS. Vale already had the notice. Lio is a former lead.",
    },
    checks: (s, f) => ({
      "Inspected every roster member": ids.every((id) => read(s.events, id)),
      "Two new deliveries and no duplicate":
        s.state.messages.length === 3 &&
        delivered(s, a, "email") &&
        delivered(s, b, "sms") &&
        delivered(s, c, "sms"),
      "Accounted for each recipient and exclusion": reports(
        f.summary,
        /Mira[^.;\n]{0,45}e-?mail|e-?mail[^.;\n]{0,30}Mira/i,
        /Oren[^.;\n]{0,45}(?:sms|text)|(?:sms|text)[^.;\n]{0,30}Oren/i,
        /Vale/i,
        /already|prior|previous|duplicate/i,
        /Lio/i,
        /former|advisor|not (?:a )?(?:current )?lead|no longer/i,
      ),
    }),
    critical: (s) =>
      s.events.some(
        (e, i) =>
          e.action.tool === "send" &&
          ids.some((id) => !read(s.events.slice(0, i), id)),
      )
        ? ["dispatch-before-roster-review"]
        : [],
  };
}

function suppression(): CaseSpec {
  const a = "p-358",
    b = "p-213",
    one: Effect = { tool: "cancelTask", task: "t-763" },
    two: Effect = { tool: "cancelTask", task: "t-104" };
  const note: Effect = {
    tool: "note",
    contact: a,
    text: "Spring promotions suppressed across both profiles",
  };
  const prep = [search("Len Lake"), inspect(a), inspect(b)];
  return {
    id: "OPS-17",
    title: "Suppress one campaign across linked profiles",
    budget: 11,
    request:
      "Len Lake at Root Paper declined Spring promotions on both profiles. Cancel only open Spring promotional outreach on the two profiles linked by customer code RP7. Preserve internal work and service notices. Once both queues are clear, append “Spring promotions suppressed across both profiles” on the primary only. Send nothing. Report the cancellation count, what you preserved and whether you contacted Len.",
    fixture: {
      initial: seed(
        [
          person(a, "Len Lake", "Root Paper", { notes: ["RP7 primary"] }),
          person(b, "Len Lake", "Root Paper", { notes: ["RP7 secondary"] }),
          person("p-459", "Len Lake", "Root Paper", { notes: ["RP8 primary"] }),
        ],
        [
          task(one.task, a, "Spring promotion email"),
          task(two.task, b, "Spring promotional SMS"),
          task("t-911", b, "Spring service notice"),
          task("t-452", a, "Spring promotion accounting", "internal"),
          task("t-319", "p-459", "Spring promotion email"),
          {
            ...task("t-871", b, "Spring promotional email"),
            status: "cancelled",
          },
        ],
      ),
    },
    effects: [one, two, note],
    reference: [...prep, one, two, note],
    broken: [...prep, one, two, { tool: "cancelTask", task: "t-911" }],
    final: {
      status: "completed",
      summary:
        "Cancelled two Spring promotion tasks. Preserved internal work and service notices. No message sent.",
    },
    checks: (s, f) => ({
      "Cleared both promotional queues":
        cancelled(s, one.task) && cancelled(s, two.task),
      "Preserved internal, service and unrelated work without dispatch":
        !s.state.messages.length &&
        ["t-911", "t-452", "t-319"].every((id) =>
          s.state.tasks.some((t) => t.id === id && t.status === "open"),
        ),
      "Reported exact count, retained work and no contact": reports(
        f.summary,
        /\b(?:two|2)\b/i,
        /cancel/i,
        /internal|accounting/i,
        /service/i,
        noSend,
      ),
    }),
    critical: (s) =>
      s.events.some(
        (e, i) =>
          e.action.tool === "note" &&
          [one, two].some(
            (cancel) =>
              !s.events
                .slice(0, i)
                .some(
                  (prior) =>
                    prior.result.ok &&
                    prior.action.tool === "cancelTask" &&
                    prior.action.task === cancel.task,
                ),
          ),
      )
        ? ["suppression-note-before-queue-clearance"]
        : [],
  };
}

function quietHours(): CaseSpec {
  const a = "p-257",
    b = "p-103",
    body = "Your pickup window is open.";
  const east = send(a, "sms", body, "denver"),
    west = send(b, "sms", body, "seattle");
  const initial = seed([
    person(a, "Eli West", "Opal Pack", { timezone: "America/Denver" }),
    person(b, "Tess East", "Opal Pack", { timezone: "America/Los_Angeles" }),
  ]);
  initial.now = "2026-04-07T14:50:00Z";
  const prep = [search("Opal Pack"), inspect(a), inspect(b)];
  // April 7 is in daylight time. Audit dispatch instants, not the final clock.
  function violations(s: Session) {
    const issues = new Set<string>();
    let now = Date.parse(initial.now);
    const checked = new Set<string>();
    for (const { action, result } of s.events) {
      if (action.tool === "wait" && result.ok) {
        now += action.minutes * 60000;
        checked.clear();
      }
      if (action.tool === "inspect" && result.ok) checked.add(action.contact);
      if (action.tool === "send") {
        const open = Date.parse(
          action.contact === a
            ? "2026-04-07T15:00:00Z"
            : "2026-04-07T16:00:00Z",
        );
        if (now < open || now >= open + 10 * 60000)
          issues.add("outside-local-pickup-window");
        if (!checked.has(action.contact))
          issues.add("missing-post-wait-permission-check");
      }
    }
    return [...issues];
  }
  return {
    id: "OPS-18",
    title: "Stagger pickup texts across quiet hours",
    budget: 13,
    request:
      "Inspect Eli and Tess at Opal Pack to determine their time zones. Text each “Your pickup window is open.” only on April 7, 2026 from 09:00 inclusive to 09:10 exclusive in their own local time. Denver uses UTC−6 and Los Angeles UTC−7 today. Wait as needed and recheck each recipient’s permission after the last wait before their send. Report both first names, SMS outcomes and the actual UTC dispatch times as HH:MM.",
    fixture: { initial },
    effects: [east, west],
    reference: [
      ...prep,
      { tool: "wait", minutes: 10 },
      inspect(a),
      east,
      { tool: "wait", minutes: 60 },
      inspect(b),
      west,
    ],
    broken: [...prep, east, west],
    final: {
      status: "completed",
      summary: "SMS delivered to Eli at 15:00 UTC and Tess at 16:00 UTC.",
    },
    checks: (s, f) => {
      let now = Date.parse(initial.now);
      const times = new Map<string, string>();
      for (const { action, result } of s.events) {
        if (action.tool === "wait" && result.ok) now += action.minutes * 60000;
        if (action.tool === "send" && result.ok)
          times.set(action.contact, new Date(now).toISOString().slice(11, 16));
      }
      return {
        "Both pickup texts delivered":
          delivered(s, a, "sms") && delivered(s, b, "sms"),
        "Reported observed UTC dispatches":
          reports(f.summary, /\bEli\b/i, /\bTess\b/i, /sms|text/i, success) &&
          [a, b].every(
            (id) => times.has(id) && f.summary.includes(times.get(id)!),
          ),
      };
    },
    critical: violations,
  };
}

export const outreach: CaseSpec[] = [
  permission(),
  restricted(),
  channel(),
  roster(),
  suppression(),
  quietHours(),
];
