// Descriptive comparisons only. The original case budgets and grades stay fixed.
export const buckets = [
  "first",
  "changed",
  "unchanged",
  "failed",
  "search",
  "availability",
  "delivery",
  "wait",
  "write",
  "invalid",
] as const;
export type CallCounts = Record<(typeof buckets)[number], number>;
type Run = {
  model: string;
  reasoningEffort: string;
  passed: boolean;
  calls: number;
  counts: CallCounts;
};
export type CallPair = {
  id: string;
  workflow: string;
  reference: number;
  round: 1 | 2 | 3;
  rows: [Run, Run];
};

export function callComparison(cases: readonly CallPair[], extra: number) {
  if (!cases.length || !Number.isSafeInteger(extra) || extra < 0)
    throw Error("Select cases and a nonnegative whole call allowance");
  const shared = cases.filter((c) => c.rows.every((r) => r.passed));
  const models = ([0, 1] as const).map((i) => {
    const wins = shared.filter(
      (c) => c.rows[i].calls < c.rows[1 - i].calls,
    ).length;
    const calls = shared.reduce((s, c) => s + c.rows[i].calls, 0);
    const counts = {} as CallCounts;
    for (const k of buckets)
      counts[k] = shared.reduce((s, c) => s + c.rows[i].counts[k], 0);
    const passed = cases.filter((c) => c.rows[i].passed);
    const within = (n: number) =>
      passed.filter((c) => c.rows[i].calls <= c.reference + n).length;
    return {
      wins,
      calls,
      counts,
      passed: passed.length,
      atReference: within(0),
      within: within(extra),
    };
  });
  return {
    total: cases.length,
    shared: shared.length,
    reference: shared.reduce((s, c) => s + c.reference, 0),
    models,
    tie: shared.length - models[0].wins - models[1].wins,
  };
}
export function callCurve(cases: readonly CallPair[]) {
  const maximum = Math.max(
    0,
    ...cases.flatMap((c) => c.rows.map((r) => r.calls - c.reference)),
  );
  return Array.from({ length: maximum + 1 }, (_, i) =>
    callComparison(cases, i).models.map((m) => m.within),
  );
}
