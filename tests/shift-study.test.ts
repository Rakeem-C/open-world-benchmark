import test from "node:test";
import assert from "node:assert/strict";
import trials from "../public/crm-shift-trials.json";
import { shiftFacts, shiftStudy } from "../src/operations/shift-study";
import { shift } from "../src/operations/shift";
import { replay } from "../src/operations/evaluate";

test("48 separate shift receipts reproduce across six groups of four", () => {
  assert.equal(
    new Set(trials.models.flatMap((m) => m.cases.map((c) => c.batch))).size,
    48,
  );
  for (const model of shiftStudy(trials)) {
    assert.equal(model.rollouts.length, 6);
    assert.equal(
      model.rollouts.reduce((n, r) => n + r.passes, 0),
      model.passed,
    );
    for (const g of model.rollouts) {
      assert.deepEqual(
        g.rows.map((r) => r.decision),
        ["Close reminder", "Close reminder", "Resend once", "Escalate"],
      );
      assert.equal(
        g.receiptPairs,
        Number(g.rows[0].passed && g.rows[2].passed) +
          Number(g.rows[1].passed && g.rows[3].passed),
      );
      assert.equal(g.failurePair, g.rows[2].passed && g.rows[3].passed);
      assert.equal(g.deliveredPair, g.rows[0].passed && g.rows[1].passed);
    }
  }
  for (const key of [
    "actions",
    "identity",
    "roster",
    "batch",
    "binding",
    "execution",
  ]) {
    const copy = structuredClone(trials);
    const m = copy.models[0],
      r = m.cases[0];
    if (key === "actions") r.actions.pop();
    if (key === "identity") m.identity.model = "other";
    if (key === "roster") m.cases.pop();
    if (key === "batch") r.batch = m.cases[1].batch;
    if (key === "binding") r.binding = m.cases[1].binding;
    if (key === "execution") copy.execution.timeoutMs++;
    assert.throws(() => shiftStudy(copy));
  }
});
test("reusing a valid plan after a fact changes works only when delivery was confirmed in both versions", () => {
  let changed = 0,
    same = 0;
  for (const a of shift)
    for (const b of shift) {
      const left = shiftFacts(a),
        right = shiftFacts(b);
      if (left.rollout !== right.rollout || a.id === b.id) continue;
      const delivery = left.failed !== right.failed,
        permission = left.permission !== right.permission;
      if (delivery === permission) continue;
      const expected = !left.failed && !right.failed;
      // Give the stale plan the new scenario's perfect report so only actions count.
      assert.equal(
        replay(b, a.reference, b.final).passed,
        expected,
        a.id + " to " + b.id,
      );
      if (expected) same++;
      else changed++;
    }
  assert.deepEqual([changed, same], [36, 12]);
});

test("shift evidence distinguishes inherited escalations from new work", () => {
  for (const m of shiftStudy(trials)) {
    const affected = m.rollouts
      .flatMap((g) => g.rows)
      .filter((r) => r.inherited.length);
    assert.deepEqual(affected.map((r) => r.id).sort(), [
      "SHF-13",
      "SHF-14",
      "SHF-15",
      "SHF-16",
    ]);
    for (const r of affected) {
      assert.deepEqual(r.inherited, ["D71 opt-out"]);
      assert.equal(r.expectedStatus, "blocked");
      assert.ok(!r.missingEscalations.includes("D71 opt-out"));
    }
  }
});

test("reported rejected calls are recoverable and occur just before the accepted report", () => {
  const models = shiftStudy(trials);
  assert.deepEqual(
    models.map((m) => m.withInvalidCalls),
    [1, 24],
  );
  for (const m of models)
    for (const r of m.rollouts.flatMap((g) => g.rows)) {
      if (!r.invalidCalls) continue;
      assert.equal(r.invalidCalls, 1);
      assert.match(r.trace.at(-1)!, /invalid_action$/);
      assert.equal(r.stages.handoff, true);
      assert.ok(r.passed);
    }
});
