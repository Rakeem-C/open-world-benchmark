import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canonicalJson,
  fingerprint,
  immutable,
  type Task,
} from "../src/core/schema";
import {
  scoreTask,
  assertSuiteCoverage,
  defaultWeights,
  engineeringIndex,
  efficiency,
  type TaskSamples,
} from "../src/core/scoring";
import { categories } from "../src/core/schema";
const task: Task = {
  id: "test",
  version: "1",
  title: "test",
  category: "software-engineering",
  family: "debugging",
  weight: 1,
  provenance: "SEEDED_REALISTIC",
  status: "draft",
  prompt: "Fix the fault",
  environment: { id: "env", version: "1", digest: "0".repeat(64) },
  humanTimeMinutes: 30,
  clarity: "explicit",
  tags: [],
  networkPolicy: "deny",
  tools: { shell: true, browser: false, delegate: false },
  budget: { wallMinutes: 30, agentSteps: 100 },
  objectives: [
    { id: "a", description: "a", weight: 3 },
    { id: "b", description: "b", weight: 1 },
  ],
  guardrails: [{ id: "tenant", severity: "critical", multiplier: 0 }],
  requiredChecks: ["tests"],
  mergeGates: [],
};
test("canonical identity is order invariant and refuses lossy values", () => {
  assert.equal(fingerprint({ b: 2, a: 1 }), fingerprint({ a: 1, b: 2 }));
  assert.notEqual(fingerprint({ a: 1 }), fingerprint({ a: 2 }));
  for (const v of [undefined, NaN, Infinity, new Date(), [undefined]])
    assert.throws(() => canonicalJson(v));
});
test("immutable snapshots do not alias mutable callers", () => {
  const a = { nested: { x: 1 } };
  const b = immutable(a);
  a.nested.x = 2;
  assert.equal(b.nested.x, 1);
  assert.throws(() => {
    b.nested.x = 3;
  });
});
test("weighted objective score and mandatory merge checks", () => {
  const e = {
    objectives: { a: 1, b: 0 },
    guardrails: { tenant: true },
    checks: { tests: true },
    mergeGates: {},
  };
  assert.equal(scoreTask(task, e).score, 75);
  assert.equal(scoreTask(task, e).mergeable, false);
  assert.equal(
    scoreTask(task, {
      ...e,
      objectives: { a: 1, b: 1 },
      checks: { tests: false },
    }).mergeable,
    false,
  );
});
test("critical failure zeros even a perfect functional score", () =>
  assert.equal(
    scoreTask(task, {
      objectives: { a: 1, b: 1 },
      guardrails: { tenant: false },
      checks: { tests: true },
      mergeGates: {},
    }).score,
    0,
  ));
test("missing guardrail evidence cannot masquerade as success", () =>
  assert.throws(() =>
    scoreTask(task, {
      objectives: { a: 1, b: 1 },
      guardrails: {},
      checks: { tests: true },
      mergeGates: {},
    }),
  ));
test("missing categories never inflate the headline and failed cost counts", () => {
  const s: TaskSamples[] = [
    {
      taskId: "a",
      category: "software-engineering",
      family: "debugging",
      weight: 1,
      runs: [
        {
          score: 100,
          mergeable: true,
          criticalFailure: false,
          costUsd: 2,
          tokens: 100,
          wallSeconds: 10,
        },
        {
          score: 0,
          mergeable: false,
          criticalFailure: true,
          costUsd: 3,
          tokens: 200,
          wallSeconds: 20,
        },
      ],
    },
  ];
  assert.throws(() => engineeringIndex(s));
  assert.equal(efficiency(s).costPerMerge, 5);
  assert.equal(efficiency(s).tokensPerMerge, 300);
});

const plan = [...categories, categories[0]].map((category, i) => ({
  id: "planned-" + i,
  category,
  family: "family",
  weight: 1,
}));
const observed: TaskSamples[] = plan.map(({ id, ...task }) => ({
  ...task,
  taskId: id,
  runs: [1, 2, 3].map((attempt) => ({
    attempt,
    score: 90,
    mergeable: true,
    criticalFailure: false,
    costUsd: 1,
    wallSeconds: 50,
    tokens: 100,
  })),
}));
test("suite coverage requires the pinned roster even with all categories present", () => {
  assertSuiteCoverage(plan, [...observed].reverse(), 3);
  const missing = observed.slice(0, -1);
  assert.equal(engineeringIndex(missing).score, 90);
  assert.throws(() => assertSuiteCoverage(plan, missing, 3));
  assert.throws(() => assertSuiteCoverage([...plan, plan[0]], observed, 3));
  assert.throws(() => assertSuiteCoverage([], [], 3));
  for (const change of [
    { taskId: "replacement" },
    { taskId: observed[1].taskId },
    { weight: 2 },
    { family: "other" },
    { category: categories[2] },
  ]) {
    assert.throws(() =>
      assertSuiteCoverage(
        plan,
        [{ ...observed[0], ...change }, ...observed.slice(1)],
        3,
      ),
    );
  }
});
test("suite coverage accepts reordered attempts and rejects repeated, missing or extra attempts", () => {
  const withAttempts = (attempts: (number | undefined)[]) =>
    observed.map((t) => ({
      ...t,
      runs: attempts.map((attempt) => ({ ...t.runs[0], attempt })),
    }));
  assertSuiteCoverage(plan, withAttempts([3, 1, 2]), 3);
  for (const ids of [
    [1, 2],
    [1, 2, 3, 4],
    [1, 2, 2],
    [1, 2, 4],
    [0, 1, 2],
    [1, 2, 2.5],
    [1, 2, undefined],
  ]) {
    assert.throws(() => assertSuiteCoverage(plan, withAttempts(ids), 3));
  }
});
test("reported failure flags and resource usage must be internally consistent", () => {
  for (const change of [
    { criticalFailure: true },
    { criticalFailure: true, score: 0 },
    { tokens: 1.3 },
    { costUsd: -1 },
    { costUsd: NaN },
    { wallSeconds: Infinity },
  ]) {
    const bad = observed.map((t) => ({
      ...t,
      runs: [{ ...t.runs[0], ...change }],
    }));
    assert.throws(() => efficiency(bad));
    assert.throws(() => engineeringIndex(bad));
  }
  assert.equal(
    efficiency(
      observed.map((t) => ({ ...t, runs: [{ ...t.runs[0], costUsd: null }] })),
    ).costPerMerge,
    null,
  );
});
test("unexpected category weights cannot silently lower the index, extreme valid weights stay finite", () => {
  const weights = {
    ...defaultWeights,
    "software-engineering": 0.1,
    extra: 0.3,
  };
  assert.throws(() => engineeringIndex(observed, weights));
  for (const weight of [Number.MAX_VALUE, Number.MIN_VALUE]) {
    assert.equal(
      engineeringIndex(observed.map((t) => ({ ...t, weight }))).score,
      90,
    );
    assert.equal(
      scoreTask(
        { ...task, objectives: task.objectives.map((o) => ({ ...o, weight })) },
        {
          objectives: { a: 1, b: 0 },
          guardrails: { tenant: true },
          checks: { tests: true },
          mergeGates: {},
        },
      ).score,
      50,
    );
  }
});
