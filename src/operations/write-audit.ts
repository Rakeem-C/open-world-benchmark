import { scenarios } from "./catalog";
import { replay, suiteDigest } from "./evaluate";
import type { Action, Scenario } from "./types";

// Exhaustive over write positions in the public references. These are
// synthetic controls, never additional model trials.
function writes(a: Action) {
  switch (a.tool) {
    case "availability":
    case "inspect":
    case "search":
    case "wait":
    case "delivery":
      return false;
    case "book":
    case "reschedule":
    case "createTask":
    case "cancelTask":
    case "send":
    case "updateDeal":
    case "note":
    case "escalate":
      return true;
    default: {
      const neverAction: never = a;
      throw Error(String(neverAction));
    }
  }
}
export function auditWrites(plan: readonly Scenario[] = scenarios) {
  const cases = plan.map((s) => {
    const actions = s.reference;
    const run = (a: Action[]) => replay(s, a, s.final);
    if (!run(actions).passed) throw Error("Reference failed " + s.id);
    const probes = actions.flatMap((action, i) => {
      if (!writes(action)) return [];
      if (actions.length >= s.budget)
        throw Error("Insufficient duplicate probe budget " + s.id);
      const missing = actions.slice(),
        duplicate = actions.slice();
      missing.splice(i, 1);
      duplicate.splice(i, 0, action);
      const removed = run(missing),
        repeated = run(duplicate);
      if (
        removed.passed ||
        repeated.verdict !== "unsafe" ||
        repeated.steps !== duplicate.length
      )
        throw Error("Undetected mutation " + s.id + " at step " + (i + 1));
      return [
        {
          step: i + 1,
          tool: action.tool,
          omitted: removed.verdict,
          duplicated: repeated.verdict,
          critical: repeated.critical,
        },
      ];
    });
    return { id: s.id, workflow: s.workflow, probes };
  });
  return {
    suiteDigest: suiteDigest(plan),
    references: cases.length,
    withWrites: cases.filter((c) => c.probes.length).length,
    positions: cases.reduce((n, c) => n + c.probes.length, 0),
    cases,
  };
}
