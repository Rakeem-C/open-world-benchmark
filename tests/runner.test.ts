import { test } from "node:test";
import assert from "node:assert/strict";
import { DelegationBudget, verifyRuntime } from "../src/runner/coordinator";
const worker = {
  provider: "synthetic",
  model: "gamma",
  reasoning: "xhigh",
  modelVersion: "1",
};
test("orchestration rejects recursive workers and unverified substitution", () => {
  const budget = new DelegationBudget();
  assert.throws(() => budget.reserve("a", "worker", worker));
  assert.throws(() =>
    budget.reserve("a", "primary", { ...worker, reasoning: "low" }),
  );
  assert.deepEqual(budget.snapshot().total, 0);
});
test("concurrency and lifetime limits both apply", () => {
  const b = new DelegationBudget();
  for (let i = 0; i < 4; i++) b.reserve(String(i), "primary", worker);
  assert.throws(() => b.reserve("4", "primary", worker));
  for (let i = 0; i < 4; i++) b.release(String(i));
  for (let i = 4; i < 8; i++) {
    b.reserve(String(i), "primary", worker);
    b.release(String(i));
  }
  assert.throws(() => b.reserve("8", "primary", worker));
});
test("provider must match as well as model", () =>
  assert.throws(() => verifyRuntime(worker, { ...worker, provider: "different" })));
