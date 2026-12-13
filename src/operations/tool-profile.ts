import { isDeepStrictEqual } from "node:util";
import type { Event, Scenario } from "./types";
import { field } from "./field";
import { desk, region } from "./desk";
import { repeatCases } from "./dispatch-repeats";
import { replay } from "./evaluate";
import { recordedTrialSchema, replayRecordedCases } from "./judgment-study";
import { verifyRoster } from "./trial-evidence";
import { buckets, type CallCounts, type CallPair } from "./usage-window";

// Classify the exact observations the operator received, never the final state.
// A repeated observation can be required even when nothing changed.
export function countCalls(events: readonly Event[]): CallCounts {
  const snapshots = new Map<string, unknown>();
  const counts: CallCounts = {
    first: 0,
    changed: 0,
    unchanged: 0,
    failed: 0,
    search: 0,
    availability: 0,
    delivery: 0,
    wait: 0,
    write: 0,
    invalid: 0,
  };
  for (const { action: a, result: r } of events) {
    switch (a.tool) {
      case "inspect":
        if (!r.ok) {
          counts.failed++;
          break;
        }
        if (
          !r.data ||
          (r.data as { contact?: { id?: string } }).contact?.id !== a.contact
        )
          throw Error("Inspection missing its contact");
        if (!snapshots.has(a.contact)) counts.first++;
        else if (isDeepStrictEqual(snapshots.get(a.contact), r.data))
          counts.unchanged++;
        else counts.changed++;
        snapshots.set(a.contact, r.data);
        break;
      case "search":
      case "delivery":
      case "wait":
      case "availability":
      case "invalid":
        counts[a.tool]++;
        break;
      case "send":
      case "escalate":
      case "updateDeal":
      case "book":
      case "reschedule":
      case "cancelTask":
      case "createTask":
      case "note":
        counts.write++;
        break;
      default: {
        const unexpected: never = a;
        throw Error("Unclassified CRM action " + typeof unexpected);
      }
    }
  }
  if (buckets.reduce((n, k) => n + counts[k], 0) !== events.length)
    throw Error("Unclassified tool calls");
  return counts;
}

export function usagePairs(
  fieldRuns: unknown,
  deskRuns: unknown,
  regionRuns: unknown,
  second: unknown,
  third: unknown,
): CallPair[] {
  const seen = new Set<string>();
  function collect(
    raw: unknown,
    plan: Scenario[],
    round: 1 | 2 | 3,
  ): CallPair[] {
    const archive = recordedTrialSchema.parse(raw);
    verifyRoster(archive, plan);
    for (const model of archive.models)
      for (const c of model.cases) {
        if (seen.has(c.batch)) throw Error("Reused session in call study");
        seen.add(c.batch);
      }
    const reports = replayRecordedCases(archive, plan, (_, r) => ({
      counts: countCalls(r.events),
    }));
    return plan.map((t, j) => {
      const control = replay(t, t.reference, t.final);
      if (!control.passed || control.steps !== t.reference.length)
        throw Error("Reference must complete the workflow");
      const row = (i: 0 | 1) => {
        const { passed, steps, counts } = reports[i].rows[j];
        const { model, reasoningEffort } = reports[i].identity;
        return { model, reasoningEffort, passed, calls: steps, counts };
      };
      return {
        id: t.id,
        round,
        workflow: t.workflow,
        reference: control.steps,
        rows: [row(0), row(1)],
      };
    });
  }
  return [
    ...collect(fieldRuns, field, 1),
    ...collect(deskRuns, desk, 1),
    ...collect(regionRuns, region, 1),
    ...collect(second, repeatCases, 2),
    ...collect(third, repeatCases, 3),
  ];
}

export function usageCsv(cases: readonly CallPair[]) {
  const header = [
    "case",
    "round",
    "workflow",
    "model",
    "effort",
    "strict_pass",
    "both_pass",
    "calls",
    "reference_calls",
    "calls_minus_reference",
    "inspect_first",
    "inspect_changed",
    "inspect_unchanged",
    "inspect_failed",
    "search",
    "availability",
    "delivery",
    "wait",
    "write_attempts",
    "invalid",
  ];
  const rows = cases.flatMap((c) =>
    c.rows.map((r) => [
      c.id,
      c.round,
      c.workflow,
      r.model,
      r.reasoningEffort,
      r.passed,
      c.rows.every((m) => m.passed),
      r.calls,
      c.reference,
      r.calls - c.reference,
      ...buckets.map((k) => r.counts[k]),
    ]),
  );
  return (
    [header, ...rows]
      .map((row) =>
        row.map((v) => '"' + String(v).replaceAll('"', '""') + '"').join(","),
      )
      .join("\n") + "\n"
  );
}
