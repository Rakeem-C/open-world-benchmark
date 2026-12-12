import { test } from "node:test";
import assert from "node:assert/strict";
import { categories } from "../src/core/schema";
import {
  bootstrapCI,
  pairedBootstrap,
  pareto,
  quantile,
} from "../src/core/statistics";
import { scoreReview } from "../src/core/review";
const samples = categories.map((category, i) => ({
  taskId: `t${i}`,
  category,
  family: category,
  weight: 1,
  runs: [70, 80, 90].map((score) => ({
    score,
    mergeable: score >= 80,
    criticalFailure: false,
    costUsd: 1,
    tokens: 100,
    wallSeconds: 1,
  })),
}));
test("hierarchical bootstrap is seeded and brackets estimate", () => {
  const a = bootstrapCI(samples, 500);
  assert.deepEqual(a, bootstrapCI(samples, 500));
  assert.equal(a.estimate, 80);
  assert.ok(a.lower < 80 && a.upper > 80);
});
test("intervals identify families where resampling cannot vary the task", () => {
  const expanded = [...samples, { ...samples[0], taskId: "another" }];
  const result = bootstrapCI(expanded, 100);
  assert.deepEqual(
    result.singletonStrata.map((s) => s.taskId),
    samples.slice(1).map((s) => s.taskId),
  );
  assert.deepEqual(
    pairedBootstrap(expanded, expanded, 100).singletonStrata,
    result.singletonStrata,
  );
});
test("invalid quantile, seed or unbalanced attempt counts cannot yield a comparison", () => {
  assert.throws(() => quantile([1, 2], NaN));
  assert.throws(() => bootstrapCI(samples, 100, Infinity));
  assert.throws(() =>
    pairedBootstrap(
      samples,
      samples.map((t) => ({ ...t, runs: t.runs.slice(0, 2) })),
      100,
    ),
  );
});
test("paired comparison holds tasks together and detects a clear advantage", () => {
  const b = samples.map((t) => ({
    ...t,
    runs: t.runs.map((r) => ({ ...r, score: r.score - 40 })),
  }));
  const result = pairedBootstrap(samples, b, 500);
  assert.equal(result.difference, 40);
  assert.equal(result.interpretation, "A leads");
  assert.throws(() => pairedBootstrap(samples, b.slice(1)));
});
test("pareto allows exact ties and excludes missing price", () =>
  assert.deepEqual(
    pareto([
      { id: "a", score: 90, resource: 1 },
      { id: "b", score: 80, resource: 2 },
      { id: "c", score: 95, resource: 3 },
      { id: "d", score: 90, resource: 1 },
      { id: "e", score: 100, resource: null },
    ]),
    ["a", "c", "d"],
  ));
test("review duplicates cannot improve recall; missing critical caps at sixty", () => {
  const defects = [
    { id: "a", severity: "critical" as const },
    { id: "b", severity: "major" as const },
  ];
  const findings = [
    { defectId: "b", severity: "major" as const, fixCorrectness: 1 },
  ];
  const a = scoreReview(defects, findings),
    b = scoreReview(defects, [...findings, ...findings]);
  assert.ok(a.score <= 60);
  assert.equal(b.recall, a.recall);
  assert.ok(b.precision < a.precision);
});
