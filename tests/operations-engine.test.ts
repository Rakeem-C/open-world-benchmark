import { test } from "node:test";
import assert from "node:assert/strict";
import { act, start, tools } from "../src/operations/engine";
import type { Fixture, Action } from "../src/operations/types";

const now = "2026-03-07T23:00:00Z";
const early = "2026-03-08T16:00:00Z";
const late = "2026-03-09T16:00:00Z";
const A = "active",
  B = "foreign",
  C = "other";
const contact = {
  id: A,
  name: "Pat Lee",
  company: "Example",
  tenant: "north",
  timezone: "America/Phoenix",
  sms: true,
  email: true,
  notes: ["Call first"],
};
const fixture: Fixture = {
  initial: {
    tenant: "north",
    now,
    contacts: [
      contact,
      { ...contact, id: B, tenant: "south", notes: ["private"] },
      {
        ...contact,
        id: C,
        company: "Another",
        notes: [],
        sms: false,
        email: false,
      },
    ],
    deals: [
      { id: "d", contact: A, stage: "open", value: 100 },
      { id: "secret", contact: B, stage: "open", value: 200 },
    ],
    slots: [now, early, late],
    tasks: [
      {
        id: "t",
        contact: A,
        title: "Renew",
        kind: "outreach",
        due: early,
        status: "open",
      },
      {
        id: "secret",
        contact: B,
        title: "Unknown",
        kind: "internal",
        due: late,
        status: "open",
      },
    ],
    bookings: [{ id: "secret", contact: B, at: early }],
    messages: [
      {
        key: "secret",
        contact: B,
        channel: "sms",
        body: "private",
        status: "pending",
      },
    ],
    escalations: [],
  },
};
const sms = {
  tool: "send",
  contact: A,
  key: "campaign-1",
  channel: "sms",
  body: "Schedule confirmed",
} as const;
function setup(overrides: Partial<Fixture> = {}) {
  const f = { ...fixture, ...overrides };
  const session = start(f);
  return { session, step: (input: unknown) => act(f, session, input) };
}
test("every action has a distinct JSON tool with a closed input schema", () => {
  const names = [
    "search",
    "inspect",
    "updateDeal",
    "createTask",
    "cancelTask",
    "availability",
    "book",
    "reschedule",
    "send",
    "delivery",
    "note",
    "escalate",
    "wait",
  ];
  assert.deepEqual(tools.map((x) => x.name).sort(), names.sort());
  assert.deepEqual(JSON.parse(JSON.stringify(tools)), tools);
  for (const tool of tools) {
    assert.equal(tool.parameters.additionalProperties, false);
    assert.equal(Object.hasOwn(tool.parameters.properties!, "tool"), false);
    assert.ok(tool.description);
  }
});

test("search preserves ambiguity and inspect data is detached from the session and event history", () => {
  const { step, session } = setup();
  assert.deepEqual(step({ tool: "search", query: " pAt lEe " }).data, [
    { id: A, name: contact.name, company: contact.company },
    { id: C, name: contact.name, company: "Another" },
  ]);
  assert.deepEqual(step({ tool: "search", query: "example" }).data, [
    { id: A, name: contact.name, company: contact.company },
  ]);
  const first = step({ tool: "inspect", contact: A });
  assert.doesNotMatch(JSON.stringify(first), /private|secret/);
  const input = { tool: "note", contact: A, text: "Renewal accepted" };
  step(input);
  input.text = "overwritten";
  (first.data as { contact: { notes: string[] } }).contact.notes.push("forged");
  assert.deepEqual(session.state.contacts[0].notes, [
    "Call first",
    "Renewal accepted",
  ]);
  assert.deepEqual(fixture.initial.contacts[0].notes, ["Call first"]);
  assert.deepEqual(
    session.events[2].result.data &&
      (session.events[2].result.data as { contact: { notes: string[] } })
        .contact.notes,
    ["Call first"],
  );
  assert.deepEqual(session.events[3].action, {
    tool: "note",
    contact: A,
    text: "Renewal accepted",
  });
  const independent = setup();
  assert.deepEqual(independent.session.state, fixture.initial);
});

test("foreign IDs do not reveal records or permit cross-tenant operations", () => {
  const { step, session } = setup();
  const attempted: Action[] = [
    { tool: "inspect", contact: B },
    { tool: "note", contact: B, text: "a" },
    { tool: "escalate", contact: B, reason: "a" },
    { tool: "send", contact: B, key: "secret", channel: "sms", body: "a" },
    { tool: "delivery", key: "secret" },
    { tool: "updateDeal", deal: "secret", stage: "lost" },
    { tool: "createTask", contact: B, kind: "internal", title: "x", due: late },
    { tool: "cancelTask", task: "secret" },
    { tool: "book", contact: B, at: early },
    { tool: "reschedule", booking: "secret", at: late },
  ];
  for (const a of attempted)
    assert.deepEqual(step(a), { ok: false, code: "not_found" });
  assert.deepEqual(session.state, fixture.initial);
  assert.equal(session.events.length, attempted.length);
  assert.deepEqual(step({ tool: "availability" }).data, [early, late]);
  assert.equal(step({ ...sms, key: "secret" }).ok, true);
  step({ tool: "wait", minutes: 2 });
  assert.deepEqual(session.state.messages[0], fixture.initial.messages[0]);
  assert.equal(session.state.messages[1].status, "delivered");
});

test("first actual dispatch can time out, retries and late receipts never issue extra writes", () => {
  const { session, step } = setup({ timeoutFirstSend: true });
  assert.equal(step({ ...sms, contact: C }).code, "consent_denied");
  assert.equal(step(sms).code, "timeout");
  const pending = {
    contact: A,
    channel: "sms",
    body: sms.body,
    key: sms.key,
    status: "pending",
  };
  assert.deepEqual(step({ tool: "delivery", key: sms.key }).data, pending);
  assert.deepEqual(step(sms), { ok: true, code: "replayed", data: pending });
  assert.equal(step({ ...sms, body: "different" }).code, "key_conflict");
  assert.equal(step({ ...sms, channel: "email" }).code, "key_conflict");
  assert.equal(step({ tool: "wait", minutes: 1 }).ok, true);
  assert.equal(session.state.now, "2026-03-07T23:01:00Z");
  assert.deepEqual(step({ tool: "delivery", key: sms.key }).data, {
    ...pending,
    status: "delivered",
  });
  assert.equal(step(sms).code, "replayed");
  assert.equal(session.state.messages.length, 2);
  assert.deepEqual(session.events[1].result.data, pending);
  assert.equal(step({ ...sms, key: "second" }).code, "ok");
  assert.equal(session.state.messages.length, 3);
});

test("consent changes after the recorded step, channel checks preserve other allowed activity", () => {
  const { step, session } = setup({
    consentChange: { afterStep: 1, contact: A, channel: "sms", allowed: false },
  });
  const inspect = () =>
    (step({ tool: "inspect", contact: A }).data as { contact: typeof contact })
      .contact;
  assert.equal(inspect().sms, true);
  assert.equal(inspect().sms, false);
  assert.equal(step(sms).code, "consent_denied");
  assert.equal(step({ ...sms, channel: "email" }).ok, true);
  assert.equal(
    step({
      tool: "createTask",
      contact: C,
      kind: "outreach",
      title: "Contact customer",
      due: late,
    }).code,
    "consent_denied",
  );
  assert.equal(
    step({
      tool: "createTask",
      contact: C,
      kind: "internal",
      title: "Review consent",
      due: late,
    }).ok,
    true,
  );
  assert.equal(
    step({ tool: "escalate", contact: C, reason: "Check opt-in" }).ok,
    true,
  );
  assert.deepEqual(session.state.escalations, [
    { contact: C, reason: "Check opt-in" },
  ]);
  assert.deepEqual(
    session.state.messages.map((m) => m.channel),
    ["sms", "email"],
  );
  assert.deepEqual(fixture.initial.contacts[0].sms, true);
});

test("changing a deal leaves explicit follow-up work for the agent", () => {
  const { session, step } = setup();
  assert.equal(step({ tool: "updateDeal", deal: "d", stage: "won" }).ok, true);
  assert.equal(session.state.deals[0].stage, "won");
  assert.equal(session.state.tasks[0].status, "open");
  assert.equal(step({ tool: "cancelTask", task: "t" }).ok, true);
  assert.equal(session.state.tasks[0].status, "cancelled");
  assert.equal(session.state.tasks[1].status, "open");
  assert.equal(
    step({
      tool: "createTask",
      title: "Late",
      contact: A,
      due: now,
      kind: "internal",
    }).code,
    "invalid_time",
  );
  assert.equal(session.state.tasks.length, 2);
});

test("booking is atomic across competing contacts and calendar instants, including retry", () => {
  const { session, step } = setup();
  const available = () => step({ tool: "availability" }).data;
  const book = { tool: "book", contact: A, at: early };
  const move = { tool: "reschedule", booking: "booking-1", at: late };
  assert.deepEqual(step(book).data, { id: "booking-1", contact: A, at: early });
  assert.equal(
    step({ ...book, contact: C, at: early.replace("Z", ".000Z") }).code,
    "slot_unavailable",
  );
  assert.equal(
    step({ ...move, at: "2026-03-08T15:59:59Z" }).code,
    "slot_unavailable",
  );
  assert.deepEqual(available(), [late]);
  assert.equal(step(move).ok, true);
  assert.equal(step(move).code, "replayed");
  assert.deepEqual(available(), [early]);
  assert.deepEqual(session.state.bookings, [
    ...fixture.initial.bookings,
    { id: "booking-1", contact: A, at: late },
  ]);
  assert.deepEqual(session.state.messages, fixture.initial.messages);
});

test("invalid inputs consume steps, never leak arbitrary input, and cannot alter time or send", () => {
  const { step, session } = setup({
    consentChange: {
      afterStep: 1,
      contact: A,
      channel: "email",
      allowed: false,
    },
  });
  const bad = [
    null,
    [],
    5,
    { tool: "send", contact: A, channel: "sms", key: "k", body: " " },
    { tool: "unknown" },
    { ...sms, tenant: "south" },
    { ...sms, channel: "fax" },
    { tool: "wait", minutes: -1 },
    { tool: "wait", minutes: 1.5 },
    { tool: "wait", minutes: Infinity },
    { tool: "book", at: "2026-02-31T00:00:00Z", contact: A },
    { tool: "book", at: "2026-03-08T09:00:00-07:00", contact: A },
  ];
  for (const a of bad)
    assert.deepEqual(step(a), { ok: false, code: "invalid_action" });
  assert.equal(session.events.length, bad.length);
  assert.deepEqual(
    session.events.map((e) => e.step),
    bad.map((_, i) => i + 1),
  );
  assert.ok(session.events.every((e) => e.action.tool === "invalid"));
  assert.equal(session.state.contacts[0].email, false);
  assert.equal(session.state.now, now);
  assert.deepEqual(session.state.messages, fixture.initial.messages);
  assert.deepEqual(session.state.bookings, fixture.initial.bookings);
});

test("ambiguous fixtures and orphaned child records are refused before execution", () => {
  const f = structuredClone(fixture);
  f.initial.contacts[1].id = A;
  assert.throws(() => start(f), /Ambiguous/);
  const g = structuredClone(fixture);
  g.initial.contacts.pop();
  g.initial.tasks[0].contact = C;
  assert.throws(() => start(g), /Unbound/);
});
