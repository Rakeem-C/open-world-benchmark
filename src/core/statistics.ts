import {
  engineeringIndex,
  mean,
  type TaskSamples,
  defaultWeights,
} from "./scoring";

export function random(seed: number) {
  if (!Number.isSafeInteger(seed)) throw new Error("Invalid random seed");
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
export function quantile(values: number[], q: number) {
  if (
    !values.length ||
    !Number.isFinite(q) ||
    q < 0 ||
    q > 1 ||
    values.some((v) => !Number.isFinite(v))
  )
    throw new Error("Invalid quantile input");
  const a = [...values].sort((x, y) => x - y),
    p = (a.length - 1) * q,
    i = Math.floor(p);
  return a[i] + (a[Math.min(i + 1, a.length - 1)] - a[i]) * (p - i);
}
function strata(samples: TaskSamples[]) {
  const groups = new Map<string, TaskSamples[]>();
  for (const t of samples) {
    const key = JSON.stringify([t.category, t.family]);
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  return [...groups.values()];
}
/** These strata vary across attempts only. Task-selection uncertainty is unknown. */
export function singletonStrata(samples: TaskSamples[]) {
  return strata(samples)
    .filter((group) => group.length === 1)
    .map(([task]) => ({
      taskId: task.taskId,
      category: task.category,
      family: task.family,
    }));
}
const pick = <T>(xs: T[], rng: () => number) =>
  xs[Math.floor(rng() * xs.length)];
function bootstrapDraw(samples: TaskSamples[], rng: () => number) {
  return strata(samples).flatMap((group, gi) =>
    group.map((_, i) => {
      const t = pick(group, rng);
      return {
        ...t,
        taskId: `${gi}-${i}`,
        runs: t.runs.map(() => pick(t.runs, rng)),
      };
    }),
  );
}
export function bootstrapCI(
  samples: TaskSamples[],
  iterations = 2000,
  seed = 71,
  weights = defaultWeights,
) {
  if (!Number.isInteger(iterations) || iterations < 100)
    throw new Error("At least 100 bootstrap iterations required");
  const estimate = engineeringIndex(samples, weights).score,
    rng = random(seed),
    draws = Array.from(
      { length: iterations },
      () => engineeringIndex(bootstrapDraw(samples, rng), weights).score,
    );
  return {
    estimate,
    lower: quantile(draws, 0.025),
    upper: quantile(draws, 0.975),
    iterations,
    seed,
    method: "hierarchical-percentile" as const,
    singletonStrata: singletonStrata(samples),
  };
}
export function pairedBootstrap(
  a: TaskSamples[],
  b: TaskSamples[],
  iterations = 2000,
  seed = 71,
) {
  if (!Number.isInteger(iterations) || iterations < 100)
    throw new Error("At least 100 iterations required");
  engineeringIndex(a);
  engineeringIndex(b);
  const bm = new Map(b.map((t) => [t.taskId, t]));
  if (
    a.length !== b.length ||
    a.some((t) => {
      const other = bm.get(t.taskId);
      return (
        !other ||
        other.category !== t.category ||
        other.family !== t.family ||
        other.weight !== t.weight ||
        other.runs.length !== t.runs.length
      );
    })
  )
    throw new Error(
      "Paired comparisons require identical task sets, weights and attempt counts",
    );
  const rng = random(seed),
    draws = Array.from({ length: iterations }, () => {
      const left: TaskSamples[] = [],
        right: TaskSamples[] = [];
      strata(a).forEach((group, gi) =>
        group.forEach((_, i) => {
          const x = pick(group, rng),
            y = bm.get(x.taskId)!;
          const taskId = `${gi}-${i}`;
          left.push({
            ...x,
            taskId,
            runs: x.runs.map(() => pick(x.runs, rng)),
          });
          right.push({
            ...y,
            taskId,
            runs: y.runs.map(() => pick(y.runs, rng)),
          });
        }),
      );
      return engineeringIndex(left).score - engineeringIndex(right).score;
    });
  const lower = quantile(draws, 0.025),
    upper = quantile(draws, 0.975);
  return {
    difference: engineeringIndex(a).score - engineeringIndex(b).score,
    lower,
    upper,
    seed,
    iterations,
    singletonStrata: singletonStrata(a),
    interpretation:
      lower > 0 ? "A leads" : upper < 0 ? "B leads" : "Within benchmark noise",
  };
}
export { pareto } from "./pareto";
export function reliability(samples: TaskSamples[]) {
  const runs = samples.flatMap((t) => t.runs),
    scores = runs.map((r) => r.score),
    m = mean(scores);
  return {
    variance:
      scores.length > 1
        ? scores.reduce((s, x) => s + (x - m) ** 2, 0) / (scores.length - 1)
        : null,
    threeRunConsistency:
      samples.length && samples.every((t) => t.runs.length === 3)
        ? samples.filter((t) => t.runs.every((r) => r.mergeable)).length /
          samples.length
        : null,
  };
}
