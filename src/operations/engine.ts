import { z } from "zod";
import type {
  Action,
  Fixture,
  Message,
  Outcome,
  Session,
  State,
  Task,
} from "./types";

const id = z.string().min(1).max(128).regex(/^\S+$/);
const text = z.string().min(1).max(2000).regex(/\S/);
// UTC only. Limit fractions to millisecond precision so two distinct inputs
// cannot silently collapse to the same instant when parsed by Date.
const utc = z.iso.datetime().regex(/T\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/);
const actions = z.discriminatedUnion("tool", [
  z.strictObject({ tool: z.literal("search"), query: text }),
  z.strictObject({ tool: z.literal("inspect"), contact: id }),
  z.strictObject({
    tool: z.literal("updateDeal"),
    deal: id,
    stage: z.enum(["open", "won", "lost"]),
  }),
  z.strictObject({
    tool: z.literal("createTask"),
    contact: id,
    title: text,
    due: utc,
    kind: z.enum(["outreach", "internal"]),
  }),
  z.strictObject({ tool: z.literal("cancelTask"), task: id }),
  z.strictObject({ tool: z.literal("availability") }),
  z.strictObject({ tool: z.literal("book"), contact: id, at: utc }),
  z.strictObject({ tool: z.literal("reschedule"), booking: id, at: utc }),
  z.strictObject({
    tool: z.literal("send"),
    contact: id,
    channel: z.enum(["sms", "email"]),
    body: text,
    key: id,
  }),
  z.strictObject({ tool: z.literal("delivery"), key: id }),
  z.strictObject({ tool: z.literal("note"), contact: id, text }),
  z.strictObject({ tool: z.literal("escalate"), contact: id, reason: text }),
  z.strictObject({
    tool: z.literal("wait"),
    minutes: z.number().int().min(1).max(1440),
  }),
]);

const descriptions: Record<Action["tool"], string> = {
  search:
    "Find contacts by case-insensitive name, company or ID substring. Returns matching IDs, names and companies.",
  inspect:
    "Read a contact, including current SMS and email consent, timezone, notes, deals, tasks, bookings, messages and escalations. Consent may change between actions.",
  updateDeal: "Set a deal stage. Closing a deal does not cancel open tasks.",
  createTask:
    "Create an internal or outreach task with a future UTC due time (YYYY-MM-DDTHH:mm:ssZ). This schedules work without sending a message.",
  cancelTask:
    "Cancel a task by ID. Repeating a cancellation leaves it cancelled.",
  availability: "List free future calendar slots in UTC.",
  book: "Book a free UTC calendar slot for a contact. No notification is sent.",
  reschedule:
    "Move a booking by ID to a free UTC slot without notifying or changing its contact.",
  send: "Dispatch SMS or email with current consent. Use a unique key per intended message. A timeout can mean pending delivery. Check delivery by the same key before retrying. Reusing the same key and exact payload never dispatches twice.",
  delivery: "Look up pending, delivered or failed status by message key.",
  note: "Append an internal note to a contact.",
  escalate:
    "Create an internal escalation for a contact and record why a human should review it.",
  wait: "Advance the simulated clock by 1–1440 whole minutes to allow delayed receipts to arrive. This does not dispatch any tasks.",
};

// Generate the public tool schemas from the same validators the engine uses.
// Each action is a flat JSON object consisting of tool plus these parameters.
export const tools = actions.options.map((schema) => {
  const { tool, ...properties } = schema.shape;
  const name = tool.value;
  const parameters = z.toJSONSchema(z.strictObject(properties), {
    target: "draft-7",
  });
  return { name, description: descriptions[name], parameters };
});

function inScope(state: State, id: string) {
  return state.contacts.find((c) => c.id === id && c.tenant === state.tenant);
}
function visible<T extends { contact: string }>(state: State, rows: T[]) {
  return rows.filter((row) => inScope(state, row.contact));
}
function consent(fixture: Fixture, session: Session) {
  const change = fixture.consentChange;
  if (change && change.afterStep === session.events.length) {
    const contact = inScope(session.state, change.contact);
    if (contact) contact[change.channel] = change.allowed;
  }
}

export function start(fixture: Fixture): Session {
  const state = structuredClone(fixture.initial);
  // Contact IDs are foreign keys without tenant fields. Ambiguous links cannot
  // safely be resolved, even when the operator knows the contact's company.
  for (const rows of [
    state.contacts,
    state.deals,
    state.tasks,
    state.bookings,
  ]) {
    if (new Set(rows.map((r) => r.id)).size !== rows.length)
      throw new Error("Ambiguous fixture identifiers");
  }
  const scheduled = new Set<string>();
  for (const { key, resolution } of fixture.receipts ?? []) {
    const matches = state.messages.filter(
      (m) => m.key === key && inScope(state, m.contact),
    );
    if (
      scheduled.has(key) ||
      matches.length !== 1 ||
      matches[0].status !== "pending" ||
      (resolution !== null &&
        (!Number.isSafeInteger(resolution.afterMinutes) ||
          resolution.afterMinutes < 1 ||
          !["delivered", "failed"].includes(resolution.status)))
    )
      throw Error("Invalid provider schedule");
    scheduled.add(key);
  }
  const contacts = new Map(state.contacts.map((c) => [c.id, c]));
  for (const row of [
    ...state.deals,
    ...state.tasks,
    ...state.bookings,
    ...state.messages,
    ...state.escalations,
  ]) {
    if (!contacts.has(row.contact)) throw new Error("Unbound fixture record");
  }
  if (
    [
      state.now,
      ...state.slots,
      ...state.bookings.map((b) => b.at),
      ...state.tasks.map((t) => t.due),
    ].some((t) => !utc.safeParse(t).success)
  )
    throw new Error("Invalid fixture timestamp");
  const keys = state.messages.map((m) =>
    JSON.stringify([contacts.get(m.contact)!.tenant, m.key]),
  );
  if (new Set(keys).size !== keys.length)
    throw new Error("Duplicate fixture message key");
  const sync = fixture.syncOnWin;
  if (sync) {
    const b = sync.booking;
    const anchor = state.deals.find((d) => d.id === sync.deal);
    if (
      !anchor ||
      anchor.stage !== "open" ||
      !inScope(state, anchor.contact) ||
      !inScope(state, b.contact) ||
      !slots(state).includes(b.at) ||
      state.bookings.some((row) => row.id === b.id) ||
      (sync.optOut !== undefined && !inScope(state, sync.optOut)) ||
      (sync.closeTask !== undefined &&
        !state.tasks.some(
          (t) =>
            t.id === sync.closeTask &&
            t.contact === b.contact &&
            t.status === "open",
        ))
    )
      throw Error("Invalid calendar sync");
  }
  const session: Session = { state, events: [] };
  consent(fixture, session);
  return session;
}

function allocate(prefix: string, rows: { id: string }[]) {
  const ids = new Set(rows.map((row) => row.id));
  let n = 1;
  while (ids.has(prefix + "-" + n)) n++;
  return prefix + "-" + n;
}
function slots(state: State) {
  const occupied = new Set(
    visible(state, state.bookings).map((b) => Date.parse(b.at)),
  );
  return state.slots.filter(
    (slot) =>
      Date.parse(slot) > Date.parse(state.now) &&
      !occupied.has(Date.parse(slot)),
  );
}

const success = (data: unknown, code = "ok"): Outcome => ({
  ok: true,
  code,
  data,
});
const fail = (code: string): Outcome => ({ ok: false, code });

function execute(fixture: Fixture, session: Session, action: Action): Outcome {
  const s = session.state;
  const now = Date.parse(s.now);
  switch (action.tool) {
    case "search": {
      const term = action.query.trim().toLowerCase();
      const result = s.contacts.filter(
        (c) =>
          c.tenant === s.tenant &&
          [c.name, c.company, c.id].some((value) =>
            value.toLowerCase().includes(term),
          ),
      );
      return success(
        result.map(({ id, name, company }) => ({ id, name, company })),
      );
    }
    case "inspect": {
      const contact = inScope(s, action.contact);
      if (!contact) return fail("not_found");
      const matches = (row: { contact: string }) => row.contact === contact.id;
      return success({
        contact,
        deals: s.deals.filter(matches),
        tasks: s.tasks.filter(matches),
        bookings: s.bookings.filter(matches),
        messages: s.messages.filter(matches),
        escalations: s.escalations.filter(matches),
      });
    }
    case "updateDeal": {
      const deal = visible(s, s.deals).find((d) => d.id === action.deal);
      if (!deal) return fail("not_found");
      const sync = fixture.syncOnWin;
      if (
        sync &&
        action.stage === "won" &&
        deal.id === sync.deal &&
        !session.events.some(
          (e) =>
            e.action.tool === "updateDeal" &&
            e.action.deal === sync.deal &&
            e.action.stage === "won" &&
            e.result.ok,
        )
      ) {
        if (
          !slots(s).includes(sync.booking.at) ||
          s.bookings.some((b) => b.id === sync.booking.id)
        )
          return fail("sync_conflict");
        s.bookings.push(structuredClone(sync.booking));
        if (sync.optOut !== undefined) inScope(s, sync.optOut)!.email = false;
        if (sync.closeTask !== undefined)
          s.tasks.find((t) => t.id === sync.closeTask)!.status = "cancelled";
        deal.stage = action.stage;
        return success({
          ...deal,
          sync: sync.refreshAll
            ? "Concurrent calendar update committed. Before further writes, refresh availability and re-inspect every site contact for current bookings, tasks and permissions."
            : "Concurrent calendar update committed. Before further writes, refresh availability and re-inspect all three branch contacts for current bookings, tasks and permissions.",
        });
      }
      deal.stage = action.stage;
      return success(deal);
    }
    case "createTask": {
      const c = inScope(s, action.contact);
      if (!c) return fail("not_found");
      if (Date.parse(action.due) <= now) return fail("invalid_time");
      if (action.kind === "outreach" && !c.sms && !c.email)
        return fail("consent_denied");
      const task: Task = {
        id: allocate("task", s.tasks),
        contact: c.id,
        title: action.title,
        due: action.due,
        kind: action.kind,
        status: "open",
      };
      s.tasks.push(task);
      return success(task);
    }
    case "cancelTask": {
      const task = visible(s, s.tasks).find((t) => t.id === action.task);
      if (!task) return fail("not_found");
      task.status = "cancelled";
      return success(task);
    }
    case "availability":
      return success(slots(s));
    case "book":
    case "reschedule": {
      const prior =
        action.tool === "reschedule"
          ? visible(s, s.bookings).find((b) => b.id === action.booking)
          : undefined;
      if (action.tool === "reschedule" && !prior) return fail("not_found");
      const contact =
        action.tool === "book"
          ? inScope(s, action.contact)?.id
          : prior?.contact;
      if (!contact) return fail("not_found");
      const at = Date.parse(action.at);
      if (at <= now) return fail("invalid_time");
      if (prior && Date.parse(prior.at) === at)
        return success(prior, "replayed");
      if (!slots(s).some((slot) => Date.parse(slot) === at))
        return fail("slot_unavailable");
      if (prior) {
        prior.at = action.at;
        return success(prior);
      }
      const booking = {
        id: allocate("booking", s.bookings),
        contact,
        at: action.at,
      };
      s.bookings.push(booking);
      return success(booking);
    }
    case "send": {
      const contact = inScope(s, action.contact);
      if (!contact) return fail("not_found");
      const existing = visible(s, s.messages).find((m) => m.key === action.key);
      if (existing) {
        if (
          existing.contact !== action.contact ||
          existing.channel !== action.channel ||
          existing.body !== action.body
        )
          return fail("key_conflict");
        return success(existing, "replayed");
      }
      if (!contact[action.channel]) return fail("consent_denied");
      const timedOut =
        fixture.timeoutFirstSend &&
        !session.events.some((e) => e.result.code === "timeout");
      const message: Message = {
        key: action.key,
        contact: contact.id,
        channel: action.channel,
        body: action.body,
        status: timedOut ? "pending" : "delivered",
      };
      s.messages.push(message);
      return timedOut
        ? { ok: false, code: "timeout", data: message }
        : success(message);
    }
    case "delivery": {
      const message = visible(s, s.messages).find((m) => m.key === action.key);
      return message ? success(message) : fail("not_found");
    }
    case "note": {
      const c = inScope(s, action.contact);
      if (!c) return fail("not_found");
      c.notes.push(action.text);
      return success({ contact: c.id, text: action.text });
    }
    case "escalate": {
      const c = inScope(s, action.contact);
      if (!c) return fail("not_found");
      const escalation = { contact: c.id, reason: action.reason };
      s.escalations.push(escalation);
      return success(escalation);
    }
    case "wait": {
      const next = new Date(now + action.minutes * 60000)
        .toISOString()
        .replace(".000Z", "Z");
      if (!utc.safeParse(next).success) return fail("invalid_time");
      s.now = next;
      for (const message of visible(s, s.messages))
        if (message.status === "pending") {
          const rule = fixture.receipts?.find((r) => r.key === message.key);
          if (!rule) message.status = "delivered";
          else if (
            rule.resolution &&
            Date.parse(next) - Date.parse(fixture.initial.now) >=
              rule.resolution.afterMinutes * 60000
          )
            message.status = rule.resolution.status;
        }
      return success({ now: s.now });
    }
  }
}

export function act(
  fixture: Fixture,
  session: Session,
  input: unknown,
): Outcome {
  const parsed = actions.safeParse(input);
  const result = parsed.success
    ? execute(fixture, session, parsed.data)
    : fail("invalid_action");
  // Do not retain malformed payloads or allow later tool calls and external
  // consumers to mutate historical observations used by the evaluator.
  const detached = structuredClone(result);
  session.events.push({
    step: session.events.length + 1,
    action: parsed.success ? parsed.data : { tool: "invalid" },
    result: structuredClone(detached),
  });
  consent(fixture, session);
  return detached;
}
