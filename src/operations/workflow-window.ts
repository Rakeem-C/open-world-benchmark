// Browser-safe. These are post-run descriptions of observed completions.
// Filtering here cannot rescore or terminate an attempt.
export type Observation = {
  id: string;
  rows: {
    seconds: number;
    steps: number;
    passed: boolean;
    earned: number | null;
  }[];
};

export const units = ["seconds", "steps"] as const;
export type WindowUnit = (typeof units)[number];
function percentile(values: number[], p: number) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length / 2;
  if (p === 0.5 && middle === Math.floor(middle))
    return (sorted[middle - 1] + sorted[middle]) / 2;
  return sorted[Math.ceil(p * sorted.length) - 1];
}
export function withinWindow(
  cases: Observation[],
  unit: WindowUnit,
  limit: number,
) {
  if (!cases.length || !Number.isFinite(limit) || limit < 0)
    throw Error("Select trials and a nonnegative limit");
  const rows = [0, 1].map((i) => {
    const list = cases.map((t) => t.rows[i]),
      inside = list.filter((x) => x[unit] <= limit);
    const totals = list.map((x) => x[unit]);
    return {
      completed: inside.filter((x) => x.passed).length,
      all: list.filter((x) => x.passed).length,
      earned:
        list[0].earned === null
          ? null
          : inside.reduce((n, x) => n + (x.earned ?? 0), 0),
      p50: percentile(totals, 0.5),
      p90: percentile(totals, 0.9),
      values: list
        .filter((x) => x.passed)
        .map((x) => x[unit])
        .sort((a, b) => a - b),
    };
  });
  const both = cases.filter((c) => c.rows.every((row) => row.passed));
  const wins = rows.map(
    (_, i) => both.filter((c) => c.rows[i][unit] < c.rows[1 - i][unit]).length,
  );
  return {
    rows,
    shared: both.length,
    wins,
    tie: both.length - wins[0] - wins[1],
  };
}
