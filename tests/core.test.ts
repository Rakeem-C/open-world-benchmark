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
  engineeringIndex,
  efficiency,
  type TaskSamples,
} from "../src/core/scoring";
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
