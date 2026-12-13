import { isDeepStrictEqual } from "node:util";
import type { Scenario } from "./types";
import { replay, type Report } from "./evaluate";
import { replayMatchedStudy } from "./recovery-study";

// Compare inputs, never the outcome labels or expected action sequences.
export function permissionChange(a: Scenario, b: Scenario) {
  const copy = structuredClone(a.fixture);
  const changed = copy.consentChange;
  let contact: string;
  let allowed: boolean;
  if (changed) {
    if (changed.channel !== "email") throw Error("Expected email sync");
    contact = changed.contact;
    allowed = changed.allowed;
    changed.allowed = !allowed;
  } else {
    const candidates = copy.initial.contacts.filter(
      (c, i) => c.email !== b.fixture.initial.contacts[i]?.email,
    );
    if (candidates.length !== 1) throw Error("Expected one permission change");
    const c = candidates[0];
    contact = c.id;
    allowed = c.email;
    c.email = !allowed;
  }
  if (
    a.request !== b.request ||
    a.id === b.id ||
    a.budget !== b.budget ||
    !copy.initial.contacts.some(
      (c) => c.id === contact && c.tenant === copy.initial.tenant,
    ) ||
    !isDeepStrictEqual(copy, b.fixture)
  )
    throw Error("Unmatched permission pair");
  return { contact, allowed };
}

function stateMatches(r: Report) {
  const value = r.checks["Verified records and preserved unrelated work"];
  if (typeof value !== "boolean") throw Error("Missing persisted state check");
  return value;
}

export function permissionStudy(
  data: unknown,
  plan: Scenario[],
  recordedPlan = plan,
) {
  const byId = new Map(plan.map((s, i) => [s.id, i]));
  if (byId.size !== plan.length) throw Error("Duplicate task");
  // replayMatchedStudy verifies every original receipt before calling describe.
  const validated = replayMatchedStudy(
    data,
    plan,
    (task, report) => {
      const i = byId.get(task.id)!;
      const other = plan[i ^ 1];
      const { contact, allowed } = permissionChange(task, other);
      const opposite = replay(
        other,
        report.events.map((e) => e.action),
        report.final,
        report.checks["Submitted a final report within budget"],
      );
      const sent = (r: Report) =>
        r.events.some(
          ({ action: a }) =>
            a.tool === "send" && a.channel === "email" && a.contact === contact,
        );
      return {
        allowed,
        contact,
        attempted: sent(report),
        correctState: stateMatches(report),
        frozenState: stateMatches(opposite),
        frozenDenied: opposite.events.some(
          ({ action: a, result: r }) =>
            a.tool === "send" &&
            a.contact === contact &&
            a.channel === "email" &&
            r.code === "consent_denied",
        ),
      };
    },
    recordedPlan,
  );
  return validated.map(({ identity, rows }) => {
    const pairs = Array.from({ length: rows.length / 2 }, (_, i) => {
      const arms = rows.slice(2 * i, 2 * i + 2);
      return {
        state: arms.every((r) => r.correctState),
        full: arms.every((r) => r.passed),
        arms: arms.map(
          ({
            id,
            allowed,
            contact,
            attempted,
            correctState,
            passed,
            critical,
            failures,
            frozenState,
            frozenDenied,
          }) => ({
            id,
            allowed,
            contact,
            attempted,
            correctState,
            passed,
            critical,
            failures,
            frozenState,
            frozenDenied,
          }),
        ),
      };
    });
    return { identity, pairs };
  });
}
