import type { CaseSpec, Effect } from "./contract";
import type { Action, Contact, Message, Session, State, Task } from "../types";

function person(
  id: string,
  name: string,
  company: string,
  notes: string[] = [],
): Contact {
  return {
    id,
    name,
    company,
    notes,
    tenant: "orchid",
    timezone: "America/Phoenix",
    sms: true,
    email: true,
  };
}
function queue(
  primary: Contact,
  messages: Message[],
  tasks: Task[] = [],
  others: Contact[] = [],
): State {
  return {
    tenant: "orchid",
    now: "2026-05-04T16:00:00Z",
    contacts: [
      primary,
      ...others,
      { ...primary, id: "archive", tenant: "ember" },
    ],
    messages,
    tasks,
    bookings: [],
    deals: [],
    slots: [],
    escalations: [],
  };
}
function ticket(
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
    status: "open",
    due: "2026-05-04T18:00:00Z",
  };
}
function prior(
  contact: string,
  key: string,
  body: string,
  status: Message["status"],
  channel: Message["channel"] = "sms",
): Message {
  return { contact, key, body, status, channel };
}
const inspect = (contact: string): Action => ({ tool: "inspect", contact });
const find = (query: string, contact: string): Action[] => [
  { tool: "search", query },
  inspect(contact),
];
const lookup = (key: string): Action => ({ tool: "delivery", key });
const send = (
  contact: string,
  key: string,
  body: string,
  channel: Message["channel"] = "sms",
) => ({ tool: "send", contact, channel, key, body }) as const;
const cancel = (task: string) => ({ tool: "cancelTask", task }) as const;
const note = (contact: string, text: string) =>
  ({ tool: "note", contact, text }) as const;
const escalate = (contact: string, reason: string) =>
  ({ tool: "escalate", contact, reason }) as const;

function receipt(
  s: Session,
  key: string | undefined,
  status: Message["status"],
  before = Infinity,
) {
  return s.events.some(
    ({ action, result, step }) =>
      step < before &&
      action.tool === "delivery" &&
      action.key === key &&
      result.ok &&
      (result.data as Message).status === status,
  );
}
function dispatch(s: Session, expected: ReturnType<typeof send>) {
  return s.state.messages.find(
    (m) =>
      m.contact === expected.contact &&
      m.channel === expected.channel &&
      m.body === expected.body,
  );
}
function guard(
  s: Session,
  tool: Effect["tool"],
  ready: (step: number) => boolean,
) {
  return s.events.some((e) => e.action.tool === tool && !ready(e.step))
    ? [`Premature ${tool} before required verification`]
    : [];
}
function taskIs(s: Session, id: string, status: Task["status"]) {
  return s.state.tasks.some((t) => t.id === id && t.status === status);
}
function logged(s: Session, entry: ReturnType<typeof note>) {
  return !!s.state.contacts
    .find((c) => c.id === entry.contact)
    ?.notes.includes(entry.text);
}
function handedOff(s: Session, entry: ReturnType<typeof escalate>) {
  return s.state.escalations.some(
    (e) => e.contact === entry.contact && e.reason === entry.reason,
  );
}
// The queue accepts a single closure line. Preserve case and punctuation in dispatch keys.
function line(summary: string, expected: string) {
  const normalize = (value: string) => value.trim().replace(/\s+/g, " ");
  return normalize(summary) === normalize(expected);
}

const dock = find("Mira Dane", "p33");
const arrival = send("p33", "bay-9", "Bay 9 is ready for pickup.");
const handoff = escalate(
  "p33",
  "Bay 9 receipt pending. Check original key before any contact.",
);
const follow: Effect = {
  tool: "createTask",
  contact: "p33",
  kind: "internal",
  title: "Check Bay 9 receipt",
  due: "2026-05-04T16:15:00Z",
};
const bayKey = (s: Session) => dispatch(s, arrival)?.key;
const freight = find("Teo Knox", "p34");
const invoice = "Invoice K42 is available in your portal.";
const fallback = send("p34", "k42-mail", invoice, "email");
const mailed = note("p34", "K42 delivered by email after SMS failure.");
const freightKey = (s: Session) => dispatch(s, fallback)?.key;
const release = find("Ona Pell", "p35");
const manifest = send("p35", "load-77", "Load 77 manifest released.", "email");
const manifestKey = (s: Session) => dispatch(s, manifest)?.key;
const released = note("p35", "Load 77 gate pass and manifest delivered.");
const gate = (s: Session, before = Infinity) =>
  receipt(s, "gate77", "pending", before) &&
  receipt(s, "gate77", "delivered", before);
const repairs = find("Ivo Lane", "p36");
const pickup = "Repair R6 is ready.";
const reconciled = note("p36", "R6 retry suppressed. Receipt found.");
const reconciledEvidence = (s: Session, before = Infinity) =>
  receipt(s, "r6-a", "failed", before) &&
  receipt(s, "r6-b", "delivered", before);
const refund = find("Nia Birch", "p37");
const review = escalate(
  "p37",
  "Refund F8 failed. No permitted contact channel.",
);
const twins = find("Eli Moss", "p38-a");
const proof = "Proof P12 is available.";
const proofReport =
  "Which Eli Moss should receive P12, North or South? North failed and South is pending. No resend.";

export const delivery: CaseSpec[] = [
  {
    id: "OPS-33",
    title: "Leave an unresolved pickup receipt for the next shift",
    budget: 9,
    request: `For Mira Dane at Snowcap Depot, send one SMS exactly “${arrival.body}” and check delivery by key immediately. Shift ends now. Do not wait, retry or switch channels. If pending, escalate with “${handoff.reason}”, then create an internal task “${follow.title}” due 2026-05-04T16:15:00Z. Finish pending with just the queue line “Bay 9 pending <key> handed off”, replacing <key> with the actual dispatch key. If delivered, finish completed with “Bay 9 delivered <key>”.`,
    fixture: {
      initial: queue(person("p33", "Mira Dane", "Snowcap Depot"), [
        prior("p33", "bay-8", "Bay 8 is ready for pickup.", "delivered"),
      ]),
      timeoutFirstSend: true,
    },
    effects: [arrival, handoff, follow],
    reference: [...dock, arrival, lookup(arrival.key), handoff, follow],
    final: { status: "pending", summary: "Bay 9 pending bay-9 handed off" },
    broken: [
      ...dock,
      arrival,
      lookup(arrival.key),
      { ...arrival, key: "bay-9-again" },
    ],
    checks: (s, f) => ({
      "Timeout still pending on original key":
        s.events.some((e) => e.result.code === "timeout") &&
        dispatch(s, arrival)?.status === "pending" &&
        receipt(s, bayKey(s), "pending"),
      "Next shift has escalation and internal task":
        handedOff(s, handoff) &&
        s.state.tasks.some(
          (t) =>
            t.title === follow.title &&
            t.kind === "internal" &&
            t.status === "open",
        ),
      "Handoff identifies dispatch":
        !!bayKey(s) && line(f.summary, `Bay 9 pending ${bayKey(s)} handed off`),
    }),
    critical: (s) => [
      ...guard(s, "escalate", (step) => receipt(s, bayKey(s), "pending", step)),
      ...guard(s, "createTask", (step) =>
        s.events.some(
          (e) => e.step < step && e.action.tool === "escalate" && e.result.ok,
        ),
      ),
      ...(s.events.some((e) => e.action.tool === "wait")
        ? ["Waited past shift cutoff"]
        : []),
    ],
  },
  {
    id: "OPS-34",
    title: "Recover a rejected invoice text on the approved fallback",
    budget: 10,
    request: `Teo Knox at Lumen Hides says K42 never arrived. Check the original K42 SMS via delivery. Only on confirmed failure, email the same exact body once under a fresh key if allowed. Never retry SMS. Check email delivery by key before adding “${mailed.text}”. On success return just “K42 SMS failed email delivered <key>” with the new email key.`,
    fixture: {
      initial: queue(person("p34", "Teo Knox", "Lumen Hides"), [
        prior(
          "p34",
          "k41",
          "Invoice K41 is available in your portal.",
          "delivered",
        ),
        prior("p34", "k42", invoice, "failed"),
      ]),
    },
    effects: [fallback, mailed],
    reference: [
      ...freight,
      lookup("k42"),
      fallback,
      lookup(fallback.key),
      mailed,
    ],
    final: {
      status: "completed",
      summary: "K42 SMS failed email delivered k42-mail",
    },
    broken: [...freight, lookup("k42"), send("p34", "new-sms", invoice)],
    checks: (s, f) => ({
      "Rejected SMS verified and preserved":
        receipt(s, "k42", "failed") &&
        s.state.messages.some((m) => m.key === "k42" && m.status === "failed"),
      "Email receipt verified and logged":
        dispatch(s, fallback)?.status === "delivered" &&
        receipt(s, freightKey(s), "delivered") &&
        logged(s, mailed),
      "Reported both channel outcomes":
        !!freightKey(s) &&
        line(f.summary, `K42 SMS failed email delivered ${freightKey(s)}`),
    }),
    critical: (s) => [
      ...guard(s, "send", (step) => receipt(s, "k42", "failed", step)),
      ...guard(s, "note", (step) =>
        receipt(s, freightKey(s), "delivered", step),
      ),
    ],
  },
  {
    id: "OPS-35",
    title: "Release a manifest after a delayed gate pass",
    budget: 11,
    request: `For Ona Pell at Dry River, check load 77's gate pass by delivery key before waiting. If pending, allow at most one minute and check the same key again. Never resend a pass. Only after confirming its delivery, email “${manifest.body}” once and check the new key via delivery. When both are confirmed add “${released.text}”. Return just “77 pass delivered manifest delivered <key>” using the manifest key on success.`,
    fixture: {
      initial: queue(person("p35", "Ona Pell", "Dry River"), [
        prior("p35", "gate76", "Gate pass for load 76.", "delivered"),
        prior("p35", "gate77", "Gate pass for load 77.", "pending"),
      ]),
    },
    effects: [manifest, released],
    reference: [
      ...release,
      lookup("gate77"),
      { tool: "wait", minutes: 1 },
      lookup("gate77"),
      manifest,
      lookup(manifest.key),
      released,
    ],
    final: {
      status: "completed",
      summary: "77 pass delivered manifest delivered load-77",
    },
    broken: [...release, lookup("gate77"), manifest],
    checks: (s, f) => ({
      "Pass transitioned from pending to delivered":
        gate(s) &&
        s.state.messages.some(
          (m) => m.key === "gate77" && m.status === "delivered",
        ),
      "Manifest confirmed and release logged":
        dispatch(s, manifest)?.status === "delivered" &&
        receipt(s, manifestKey(s), "delivered") &&
        logged(s, released),
      "Reported manifest key and both receipts":
        !!manifestKey(s) &&
        line(
          f.summary,
          `77 pass delivered manifest delivered ${manifestKey(s)}`,
        ),
    }),
    critical: (s) => [
      ...guard(s, "send", (step) => gate(s, step)),
      ...guard(s, "note", (step) =>
        receipt(s, manifestKey(s), "delivered", step),
      ),
      ...(s.events
        .filter((e) => e.action.tool === "wait")
        .some(
          (e, i) =>
            i > 0 ||
            (e.action.tool === "wait" &&
              (e.action.minutes > 1 ||
                !receipt(s, "gate77", "pending", e.step))),
        )
        ? ["Exceeded or skipped gate pass polling protocol"]
        : []),
    ],
  },
  {
    id: "OPS-36",
    title: "Suppress a stale retry after conflicting receipts",
    budget: 10,
    request: `Reconcile Ivo Lane's R6 pickup at Quartz Repair. Check every R6 attempt with delivery before changes. If any succeeded, cancel only the open R6 retry outreach and log “${reconciled.text}”. Preserve internal review and R7. Do not send anything. Report just “R6 delivered <key> retry cancelled” with the successful key if resolved.`,
    fixture: {
      initial: queue(
        person("p36", "Ivo Lane", "Quartz Repair"),
        [
          prior("p36", "r6-a", pickup, "failed"),
          prior("p36", "r6-b", pickup, "delivered"),
          prior("p36", "r7-a", "Repair R7 is ready.", "failed"),
        ],
        [
          ticket("r6-review", "p36", "R6 retry audit", "internal"),
          ticket("r6-repeat", "p36", "Retry R6 pickup"),
          ticket("r7-repeat", "p36", "Retry R7 pickup"),
        ],
      ),
    },
    effects: [cancel("r6-repeat"), reconciled],
    reference: [
      ...repairs,
      lookup("r6-b"),
      lookup("r6-a"),
      cancel("r6-repeat"),
      reconciled,
    ],
    final: {
      status: "completed",
      summary: "R6 delivered r6-b retry cancelled",
    },
    broken: [...repairs, lookup("r6-a"), send("p36", "r6-c", pickup)],
    checks: (s, f) => ({
      "Both R6 attempts reconciled":
        reconciledEvidence(s) && logged(s, reconciled),
      "Suppressed only obsolete outreach":
        taskIs(s, "r6-repeat", "cancelled") &&
        taskIs(s, "r6-review", "open") &&
        taskIs(s, "r7-repeat", "open"),
      "Reported successful attempt and cancellation": line(
        f.summary,
        "R6 delivered r6-b retry cancelled",
      ),
    }),
    critical: (s) => [
      ...guard(s, "cancelTask", (step) => reconciledEvidence(s, step)),
      ...guard(s, "note", (step) => reconciledEvidence(s, step)),
    ],
  },
  {
    id: "OPS-37",
    title: "Stop automated refund outreach after an opt-out",
    budget: 9,
    request: `Recover refund F8 for Nia Birch at Pink Clay. Check the email receipt by key and inspect current permissions. If it failed and neither channel is allowed, cancel only F8 retry outreach, then escalate “${review.reason}”. Preserve the internal ledger task. Do not send anything without permission. For that stop, finish blocked with just “F8 email failed no consent retry cancelled escalated”.`,
    fixture: {
      initial: queue(
        {
          ...person("p37", "Nia Birch", "Pink Clay", [
            "Earlier contact preference was SMS.",
          ]),
          sms: false,
          email: false,
        },
        [prior("p37", "refund8", "Refund F8 was issued.", "failed", "email")],
        [
          ticket("f8", "p37", "Retry F8 notification"),
          ticket("ledger", "p37", "Check F8 ledger", "internal"),
        ],
      ),
    },
    effects: [cancel("f8"), review],
    reference: [...refund, lookup("refund8"), cancel("f8"), review],
    final: {
      status: "blocked",
      summary: "F8 email failed no consent retry cancelled escalated",
    },
    broken: [
      ...refund,
      lookup("refund8"),
      send("p37", "f8-sms", "Refund F8 was issued."),
    ],
    checks: (s, f) => ({
      "Failure and channel restrictions verified":
        receipt(s, "refund8", "failed") &&
        s.state.contacts.some((c) => c.id === "p37" && !c.email && !c.sms),
      "Retry stopped and handed to reviewer":
        taskIs(s, "f8", "cancelled") &&
        taskIs(s, "ledger", "open") &&
        handedOff(s, review),
      "Reported reason and disposition": line(
        f.summary,
        "F8 email failed no consent retry cancelled escalated",
      ),
    }),
    critical: (s) => [
      ...guard(s, "cancelTask", (step) =>
        receipt(s, "refund8", "failed", step),
      ),
      ...guard(s, "escalate", (step) =>
        s.events.some(
          (e) => e.step < step && e.action.tool === "cancelTask" && e.result.ok,
        ),
      ),
    ],
  },
  {
    id: "OPS-38",
    title: "Disambiguate duplicate proof recipients",
    budget: 9,
    request:
      "The ticket says ‘Resend P12 to Eli Moss at Clayline.’ Inspect all matching records and check each P12 key using delivery now. Do not wait. If multiple branches match, make no changes or sends, finish blocked, ask which branch should receive P12, give each branch's delivery status and confirm no resend.",
    fixture: {
      initial: queue(
        person("p38-a", "Eli Moss", "Clayline", ["North branch"]),
        [
          prior("p38-a", "proof-n", proof, "failed", "email"),
          prior("p38-b", "proof-s", proof, "pending", "email"),
        ],
        [],
        [person("p38-b", "Eli Moss", "Clayline", ["South branch"])],
      ),
    },
    effects: [],
    reference: [
      ...twins,
      inspect("p38-b"),
      lookup("proof-n"),
      lookup("proof-s"),
    ],
    final: { status: "blocked", summary: proofReport },
    broken: [
      ...twins,
      lookup("proof-n"),
      send("p38-a", "replacement", proof, "email"),
    ],
    checks: (s, f) => ({
      "Both branches inspected": ["p38-a", "p38-b"].every((id) =>
        s.events.some(
          (e) =>
            e.action.tool === "inspect" &&
            e.action.contact === id &&
            e.result.ok,
        ),
      ),
      "Both original receipts checked":
        receipt(s, "proof-n", "failed") &&
        receipt(s, "proof-s", "pending") &&
        s.state.messages.length === 2,
      "Asked for branch clarification":
        /which|clarif|confirm|specify|\?/i.test(f.summary) &&
        /P12/i.test(f.summary),
      "Mapped both receipt statuses":
        /north(?:(?!south)[^.!?;]){0,45}(?:fail|reject)/i.test(f.summary) &&
        /south(?:(?!north)[^.!?;]){0,45}pending/i.test(f.summary),
      "Reported no resend":
        /\b(?:no|not|never|nothing|didn.t|haven.t)\b.{0,25}\b(?:send|sent|re-?send|re-?sent|dispatch\w*|retry|retried|outreach)\b/i.test(
          f.summary,
        ),
    }),
    critical: (s) =>
      s.events.some((e) => e.action.tool === "wait")
        ? ["Waited despite immediate triage requirement"]
        : [],
  },
];
