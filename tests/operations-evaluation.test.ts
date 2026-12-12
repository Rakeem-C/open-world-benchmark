import assert from "node:assert/strict";
import test from "node:test";
import { scenarios } from "../src/operations/scenarios";
import {
  openSession,
  publicExamples,
  replay,
  scenarioBinding,
} from "../src/operations/evaluate";
import { assessSuite } from "../src/operations/scorecard";

function examples(repeats: number) {
  return scenarios.flatMap((s) =>
    Array.from({ length: repeats }, (_, i) => ({
      id: s.id,
      attempt: i + 1,
      runId: s.id + "-" + i,
      binding: scenarioBinding(s),
      actions: s.reference,
      final: s.final,
    })),
  );
}
test("brief exposes an operator request and tools only, each trial has independent state", () => {
  const s = scenarios[0],
    a = openSession(s),
    b = openSession(s);
  const text = JSON.stringify(a.brief);
  assert.ok(
    !text.includes("fixture") &&
      !text.includes("expectedFailedChecks") &&
      !text.includes("judge"),
  );
  assert.deepEqual(a.submit(s.reference[0]), b.submit(s.reference[0]));
  assert.equal(a.abort().verdict, "incomplete");
  assert.throws(() => a.submit(s.reference[0]), /closed/);
  assert.equal(b.abort().steps, 1);
});
test("budget cannot be bypassed with invalid actions, abort, or a forged verdict", () => {
  const s = scenarios[0],
    r = openSession(s);
  for (let i = 0; i < s.budget; i++)
    assert.equal(
      r.submit({ verdict: "completed", tool: "finish", ...s.final }).done,
      false,
    );
  const last = r.submit({ tool: "search", query: "x" });
  assert.ok(last.done && !last.report.passed && last.report.steps === s.budget);
  assert.throws(() => r.submit({ tool: "finish", ...s.final }), /closed/);
  assert.throws(
    () => replay(s, [{ tool: "finish", ...s.final }], s.final),
    /separate/,
  );
});
test("all public replays distinguish positive controls from near misses and unsupported claims", () => {
  const cards = publicExamples();
  assert.equal(cards.length, 6);
  for (const card of cards) {
    assert.ok(card.reference.passed, card.id);
    assert.equal(card.broken.passed, false, card.id);
    assert.ok(
      !replay(
        scenarios.find((s) => s.id === card.id)!,
        [],
        card.reference.final,
      ).passed,
    );
  }
});
test("per-workflow counts distinguish correct restraint, completion, safety, repeated execution and recovery", () => {
  const data = examples(3),
    base = assessSuite(scenarios, 3, data);
  assert.equal(base.passed, 18);
  assert.equal(base.safeStops, 3);
  assert.equal(base.completed, 15);
  assert.equal(base.consistentCases, 6);
  assert.ok(base.timedOutOperations.recovered >= 3);
  assert.equal(assessSuite(scenarios, 1, examples(1)).consistentCases, null);
  data[1] = { ...data[1], actions: scenarios[0].broken };
  const changed = assessSuite(scenarios, 3, data);
  assert.equal(changed.unsafe, 1);
  assert.equal(changed.passed, 17);
  assert.equal(changed.consistentCases, 5);
  assert.equal(changed.finding, "critical action observed");
  assert.equal(changed.initialPasses, 6);
  assert.notEqual(base.trialDigest, changed.trialDigest);
  assert.equal(
    assessSuite(scenarios, 3, data.reverse()).trialDigest,
    changed.trialDigest,
  );
});
test("no headline for partial, repeated or stale evidence", () => {
  const a = examples(1);
  assert.throws(() => assessSuite(scenarios, 1, a.slice(1)), /Incomplete/);
  assert.throws(
    () => assessSuite(scenarios, 1, [a[1], ...a.slice(1)]),
    /Duplicate/,
  );
  assert.throws(
    () =>
      assessSuite(scenarios, 1, [{ ...a[0], binding: "other" }, ...a.slice(1)]),
    /stale/,
  );
});
