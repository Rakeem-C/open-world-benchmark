import { field } from "./field";
import { recordedTrialSchema, replayRecordedCases } from "./judgment-study";
import { verifyRoster } from "./trial-evidence";
import { suiteDigest } from "./evaluate";
import { dispatchValue } from "./dispatch-value";
import { fingerprint } from "../core/schema";
import plan from "../../public/crm-dispatch-repeat-plan.json";

export const repeatCases = field.filter(
  (t) => t.workflow === "Dispatch recovery",
);

// The first round is a view of the frozen 48-case run. The next two are
// independent 12-case collections. No score replaces a previous result.
export function dispatchRepeats(
  first: unknown,
  second: unknown,
  third: unknown,
) {
  if (
    fingerprint(first) !== plan.initialTrialDigest ||
    suiteDigest(repeatCases) !== plan.suiteDigest
  )
    throw Error("Unexpected dispatch baseline");
  const seen = new Set<string>();
  const rounds = [first, second, third].map((data, k) => {
    const cases = k === 0 ? field : repeatCases;
    const archive = recordedTrialSchema.parse(data);
    verifyRoster(archive, cases);
    for (const { cases: rows } of archive.models)
      for (const r of rows) {
        if (seen.has(r.batch)) throw Error("Repeated dispatch session");
        seen.add(r.batch);
      }
    return replayRecordedCases(archive, cases, (task, r) => ({
      price: dispatchValue(task, r),
      invalid: r.events.filter((e) => e.result.code === "invalid_action")
        .length,
      denied: r.events.filter((e) => e.result.code === "consent_denied").length,
    }));
  });
  return rounds[0].map((m, i) => {
    const rows = repeatCases.map(({ id }, j) => {
      const attempts = rounds.map((round) => {
        const r = round[i].rows[j];
        if (r.id !== id) throw Error("Wrong dispatch case");
        return {
          passed: r.passed,
          steps: r.steps,
          verdict: r.verdict,
          net: r.price?.net ?? null,
          best: r.price?.target ?? null,
          invalid: r.invalid,
          denied: r.denied,
        };
      });
      return { id, attempts, consistent: attempts.every((t) => t.passed) };
    });
    const counts = rounds.map(
      (_, k) => rows.filter((r) => r.attempts[k].passed).length,
    );
    return {
      identity: m.identity,
      rows,
      counts,
      followUp: counts[1] + counts[2],
      consistent: rows.filter((r) => r.consistent).length,
      pairs: rows.filter(
        (r, j) => j % 2 === 0 && r.consistent && rows[j + 1].consistent,
      ).length,
    };
  });
}
export type Repeats = ReturnType<typeof dispatchRepeats>;
export function repeatsCsv(repeats: Repeats) {
  const rows = [
    [
      "case",
      "model",
      "effort",
      "round",
      "strict_pass",
      "verdict",
      "calls",
      "rejected_calls",
      "consent_denials",
      "booked_margin",
      "best_margin",
    ],
  ];
  for (const m of repeats)
    for (const c of m.rows)
      for (const [i, r] of c.attempts.entries())
        rows.push(
          [
            c.id,
            m.identity.model,
            m.identity.reasoningEffort,
            i + 1,
            r.passed,
            r.verdict,
            r.steps,
            r.invalid,
            r.denied,
            r.net,
            r.best,
          ].map((x) => (x == null ? "" : String(x))),
        );
  return rows.map((row) => row.join(",")).join("\n") + "\n";
}
