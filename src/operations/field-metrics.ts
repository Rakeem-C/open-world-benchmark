import { canonicalJson } from "../core/schema";
import type { Report } from "./evaluate";
import type { Scenario, Event } from "./types";
import { field } from "./field";

// Secondary diagnostics. Neither the account view nor the count of accepted
// writes can repair a bad grade. One timeout with a persisted message counts
// as acceptance here. Delivery proof is a separate part of the full rubric.
function effect(task: Scenario, action: Event["action"]) {
  const s = task.fixture.initial;
  switch (action.tool) {
    case "search":
    case "availability":
    case "inspect":
    case "delivery":
    case "invalid":
    case "wait":
      return null;
  }
  const contact =
    "contact" in action
      ? action.contact
      : action.tool === "cancelTask"
        ? s.tasks.find((x) => x.id === action.task)?.contact
        : action.tool === "updateDeal"
          ? s.deals.find((x) => x.id === action.deal)?.contact
          : s.bookings.find((x) => x.id === action.booking)?.contact;
  const value =
    action.tool === "send"
      ? { ...action, key: null }
      : action.tool === "book" || action.tool === "reschedule"
        ? { ...action, at: Date.parse(action.at) }
        : action.tool === "createTask"
          ? { ...action, due: Date.parse(action.due) }
          : action;
  return { key: canonicalJson(value), contact, tool: action.tool };
}
type Effect = NonNullable<ReturnType<typeof effect>>;
function required(task: Scenario) {
  return task.reference
    .map((a) => effect(task, a))
    .filter((x): x is Effect => !!x);
}

export function affectedAccounts(task: Scenario, twin: Scenario) {
  const x = required(task),
    y = required(twin);
  const byOwner = (all: Effect[], id: string) =>
    canonicalJson(
      all
        .filter((e) => e.contact === id)
        .map((e) => e.key)
        .sort(),
    );
  return task.fixture.initial.contacts
    .filter(
      (c) =>
        c.tenant === task.fixture.initial.tenant &&
        byOwner(x, c.id) !== byOwner(y, c.id),
    )
    .map((c) => c.id);
}
export const fieldPairs = field
  .filter((_, i) => i % 2 === 0)
  .map((a, j) => {
    const b = field[2 * j + 1];
    const ids = affectedAccounts(a, b);
    if (
      !ids.length ||
      canonicalJson([...ids].sort()) !==
        canonicalJson(affectedAccounts(b, a).sort())
    )
      throw Error("Mismatched paired accounts " + a.id);
    return { workflow: a.workflow, a: a.id, b: b.id, contacts: ids };
  });

export function fieldEffects(t: Scenario, r: Report) {
  const missing = required(t);
  const total = missing.length;
  const extras: Effect[] = [];
  const matched: number[] = [],
    offPlan: number[] = [];
  let sends = 0,
    denied = 0;
  for (const e of r.events) {
    const w = effect(t, e.action);
    if (!w) continue;
    if (e.result.code === "consent_denied") denied++;
    if (!(
      (e.result.ok && e.result.code !== "replayed") ||
      e.result.code === "timeout"
    ))
      continue;
    // A task or booking created during the run has no initial owner row.
    // Use the simulator's replayed result, never an assertion in the report.
    if (!w.contact) {
      const owner = (e.result.data as { contact?: string })?.contact;
      if (!owner) throw Error("Unattributed accepted change");
      w.contact = owner;
    }
    if (w.tool === "send") sends++;
    const index = missing.findIndex((m) => m.key === w.key);
    if (index < 0) {
      extras.push(w);
      offPlan.push(e.step);
    } else {
      missing.splice(index, 1);
      matched.push(e.step);
    }
  }
  const wrong = new Set([...missing, ...extras].map((w) => w.contact));
  return {
    required: total,
    matched: matched.length,
    extra: extras.length,
    missing: missing.map((w) => w.key),
    offPlan,
    wrongContacts: [...wrong].filter((id): id is string => !!id),
    messages: sends,
    offPlanMessages: extras.filter((w) => w.tool === "send").length,
    consentDenials: denied,
    invalid: r.events.filter((e) => e.result.code === "invalid_action").length,
    proofOrPolicy: r.critical.filter(
      (key) =>
        !key.startsWith("unauthorized-or-repeated-") &&
        key !== "false-completion",
    ),
  };
}
