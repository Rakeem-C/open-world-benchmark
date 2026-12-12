import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { tasks, demoRows } from "../src/data/demo";
import { workflowReport, gaps } from "../src/data/workflows";
import { crmScenarios } from "../src/core/crm-scenarios";

test("CRM dashboard mirrors all published manifests, including snapshot bindings", () => {
  const path = "benchmarks/open-world-0.1/tasks/";
  assert.deepEqual(
    tasks.map((t) => t.id + ".json").sort(),
    readdirSync(path)
      .filter((f) => f.endsWith(".json"))
      .sort(),
  );
  for (const task of tasks)
    assert.deepEqual(
      task,
      JSON.parse(readFileSync(path + task.id + ".json", "utf8")),
    );
  assert.deepEqual(
    gaps.map((g) => g[0]),
    crmScenarios.map((s) => s.id),
  );
  assert.ok(gaps.every(([id]) => !tasks.some((t) => t.id === id)));
});
test("CRM results require all attempts and flag a failed retry", () => {
  const samples = structuredClone(demoRows[0].samples);
  for (const t of samples)
    for (const r of t.runs)
      Object.assign(r, { mergeable: true, criticalFailure: false, score: 100 });
  const report = () => workflowReport(tasks, samples, 3);
  assert.equal(
    report().reduce((n, t) => n + t.repeatable, 0),
    10,
  );
  const target = samples.find((t) => t.taskId === "OWB-ARCH-001")!;
  Object.assign(target.runs[1], {
    score: 0,
    mergeable: false,
    criticalFailure: true,
  });
  assert.deepEqual(report()[0], {
    name: "Neo & approvals",
    repeatable: 0,
    total: 1,
    failures: 1,
    merges: 2,
    attempts: 3,
  });
  target.runs.pop();
  assert.throws(report, /coverage/i);
});
