import {
  categories,
  evidenceSchema,
  taskSchema,
  type Category,
  type Evidence,
  type Task,
} from "./schema";

function exactKeys(
  expected: string[],
  actual: Record<string, unknown>,
  label: string,
) {
  if (
    expected.length !== Object.keys(actual).length ||
    expected.some((k) => !Object.hasOwn(actual, k))
  )
    throw new Error(`Incomplete or unexpected ${label} evidence`);
}
export function scoreTask(
  rawTask: Task,
  rawEvidence: Evidence,
  threshold = 80,
) {
  const task = taskSchema.parse(rawTask),
    evidence = evidenceSchema.parse(rawEvidence);
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100)
    throw new Error("Invalid merge threshold");
  exactKeys(
    task.objectives.map((x) => x.id),
    evidence.objectives,
    "objective",
  );
  exactKeys(
    task.guardrails.map((x) => x.id),
    evidence.guardrails,
    "guardrail",
  );
  exactKeys(task.requiredChecks, evidence.checks, "check");
  exactKeys(task.mergeGates, evidence.mergeGates, "merge gate");
  const objectiveScore = weightedMean(
    task.objectives,
    (o) => evidence.objectives[o.id] * 100,
  );
  const criticalFailure = task.guardrails.some(
    (g) => g.severity === "critical" && !evidence.guardrails[g.id],
  );
  const multiplier = task.guardrails.reduce(
    (m, g) => (evidence.guardrails[g.id] ? m : m * g.multiplier),
    1,
  );
  const score = criticalFailure ? 0 : objectiveScore * multiplier;
  return {
    score,
    objectiveScore,
    criticalFailure,
    mergeable:
      score >= threshold &&
      !criticalFailure &&
      Object.values(evidence.checks).every(Boolean) &&
      Object.values(evidence.mergeGates).every(Boolean),
  };
}
export interface TaskSamples {
  taskId: string;
  category: Category;
  family: string;
  weight: number;
  runs: {
    /** Required for suite coverage. Resampling can repeat an attempt. */
    attempt?: number;
    score: number;
    mergeable: boolean;
    criticalFailure: boolean;
    costUsd: number | null;
    tokens: number;
    wallSeconds: number;
  }[];
}
export const defaultWeights: Record<Category, number> = {
  "software-engineering": 0.4,
  "architecture-evolution": 0.2,
  "agentic-execution": 0.2,
  "review-safety": 0.2,
};
export const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
function weightedMean<T extends { weight: number }>(
  items: T[],
  value: (item: T) => number,
) {
  // Rescale extreme finite weights before multiplication or summation overflows.
  const max = items.reduce((m, item) => Math.max(m, item.weight), 0);
  const scale =
    max > Number.MAX_VALUE / items.length / 100 || max < 1e-300 ? max : 1;
  const result =
    items.reduce((sum, item) => sum + (item.weight / scale) * value(item), 0) /
    items.reduce((sum, item) => sum + item.weight / scale, 0);
  if (!Number.isFinite(result)) throw new Error("Invalid weighted score");
  return Math.min(100, result);
}
function validateSamples(samples: readonly TaskSamples[]) {
  if (new Set(samples.map((x) => x.taskId)).size !== samples.length)
    throw new Error("Duplicate task samples");
  for (const task of samples) {
    if (
      !task.taskId.trim() ||
      !task.family.trim() ||
      !categories.includes(task.category) ||
      !Number.isFinite(task.weight) ||
      task.weight <= 0 ||
      !Array.isArray(task.runs) ||
      !task.runs.length
    )
      throw new Error("Invalid task sample");
    for (const run of task.runs) {
      if (
        !run ||
        !Number.isFinite(run.score) ||
        run.score < 0 ||
        run.score > 100 ||
        typeof run.mergeable !== "boolean" ||
        typeof run.criticalFailure !== "boolean" ||
        (run.criticalFailure && (run.score !== 0 || run.mergeable)) ||
        (run.costUsd !== null &&
          (!Number.isFinite(run.costUsd) || run.costUsd < 0)) ||
        !Number.isSafeInteger(run.tokens) ||
        run.tokens < 0 ||
        !Number.isFinite(run.wallSeconds) ||
        run.wallSeconds < 0
      )
        throw new Error("Invalid run sample");
    }
  }
}

/** Use the independently pinned task plan before reporting a full-suite score.
 * This checks coverage, not the provenance of submitted evidence.
 */
export function assertSuiteCoverage(
  tasks: readonly Pick<Task, "id" | "category" | "family" | "weight">[],
  samples: readonly TaskSamples[],
  repeats: number,
) {
  if (!tasks.length || !Number.isSafeInteger(repeats) || repeats < 1)
    throw new Error("Invalid suite plan");
  const plan = new Map(tasks.map((task) => [task.id, task]));
  if (plan.size !== tasks.length) throw new Error("Duplicate planned task");
  validateSamples(samples);
  if (plan.size !== samples.length)
    throw new Error("Incomplete or extra suite tasks");
  for (const sample of samples) {
    const task = plan.get(sample.taskId);
    if (
      !task ||
      task.category !== sample.category ||
      task.family !== sample.family ||
      task.weight !== sample.weight
    )
      throw new Error("Task does not match suite plan: " + sample.taskId);
    const attempts = new Set(sample.runs.map((run) => run.attempt));
    if (
      sample.runs.length !== repeats ||
      attempts.size !== repeats ||
      sample.runs.some(
        ({ attempt }) =>
          attempt === undefined ||
          !Number.isSafeInteger(attempt) ||
          attempt < 1 ||
          attempt > repeats,
      )
    )
      throw new Error("Attempt coverage mismatch: " + sample.taskId);
  }
}

export function engineeringIndex(
  samples: TaskSamples[],
  weights = defaultWeights,
) {
  validateSamples(samples);
  if (
    Object.keys(weights).length !== categories.length ||
    categories.some(
      (c) =>
        !Object.hasOwn(weights, c) ||
        !Number.isFinite(weights[c]) ||
        weights[c] <= 0,
    ) ||
    Math.abs(Object.values(weights).reduce((a, b) => a + b, 0) - 1) > 1e-9
  )
    throw new Error("Invalid category weights");
  const scores = {} as Record<Category, number>;
  for (const category of categories) {
    const ts = samples.filter((t) => t.category === category);
    if (!ts.length) throw new Error(`Missing category: ${category}`);
    scores[category] = weightedMean(ts, (t) =>
      mean(t.runs.map((r) => r.score)),
    );
  }
  return {
    score: categories.reduce((s, c) => s + weights[c] * scores[c], 0),
    categories: scores,
  };
}
export function efficiency(samples: TaskSamples[]) {
  validateSamples(samples);
  const runs = samples.flatMap((t) => t.runs),
    merges = runs.filter((r) => r.mergeable).length;
  const knownCost = runs.every((r) => r.costUsd !== null);
  return {
    mergeRate: runs.length ? merges / runs.length : null,
    criticalFailureRate: runs.length
      ? runs.filter((r) => r.criticalFailure).length / runs.length
      : null,
    costPerMerge:
      merges && knownCost
        ? runs.reduce((s, r) => s + r.costUsd!, 0) / merges
        : null,
    tokensPerMerge: merges
      ? runs.reduce((s, r) => s + r.tokens, 0) / merges
      : null,
    secondsPerMerge: merges
      ? runs.reduce((s, r) => s + r.wallSeconds, 0) / merges
      : null,
  };
}
