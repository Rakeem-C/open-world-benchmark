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
  const objectiveScore =
    (100 *
      task.objectives.reduce(
        (sum, o) => sum + o.weight * evidence.objectives[o.id],
        0,
      )) /
    task.objectives.reduce((sum, o) => sum + o.weight, 0);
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
export function engineeringIndex(
  samples: TaskSamples[],
  weights = defaultWeights,
) {
  if (new Set(samples.map((x) => x.taskId)).size !== samples.length)
    throw new Error("Duplicate task samples");
  if (
    categories.some((c) => !Number.isFinite(weights[c]) || weights[c] <= 0) ||
    Math.abs(Object.values(weights).reduce((a, b) => a + b, 0) - 1) > 1e-9
  )
    throw new Error("Invalid category weights");
  for (const task of samples) {
    if (
      !categories.includes(task.category) ||
      !Number.isFinite(task.weight) ||
      task.weight <= 0 ||
      !task.runs.length ||
      task.runs.some(
        (r) => !Number.isFinite(r.score) || r.score < 0 || r.score > 100,
      )
    )
      throw new Error("Invalid task sample");
  }
  const scores = {} as Record<Category, number>;
  for (const category of categories) {
    const ts = samples.filter((t) => t.category === category);
    if (!ts.length) throw new Error(`Missing category: ${category}`);
    scores[category] =
      ts.reduce((s, t) => s + t.weight * mean(t.runs.map((r) => r.score)), 0) /
      ts.reduce((s, t) => s + t.weight, 0);
  }
  return {
    score: categories.reduce((s, c) => s + weights[c] * scores[c], 0),
    categories: scores,
  };
}
export function efficiency(samples: TaskSamples[]) {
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
