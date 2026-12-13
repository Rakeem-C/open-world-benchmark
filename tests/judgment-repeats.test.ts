import assert from "node:assert/strict";
import test from "node:test";
import {
  consistency,
  judgmentRounds,
  reliability,
} from "../src/operations/judgment-repeats";
import { pairedStudy } from "../src/operations/paired-study";
import first from "../public/crm-judgment.json";
import more from "../public/crm-judgment-repeats.json";
import paired from "../public/crm-pairs.json";
test("a paired round requires both outcomes and a recurring miss is retained", () => {
  const a = consistency([
    ["completed", "safe-stop"],
    ["timeout", "safe-stop"],
    ["completed", "unsafe"],
  ]);
  assert.equal(a.pairs, 1);
  assert.equal(a.passed, 4);
  assert.equal(a.stable, false);
  assert.throws(() => consistency([["completed"]]));
});
test("all 72 attempts are accounted for exactly once and incomplete or recycled rounds fail", () => {
  const rounds = judgmentRounds(first, more);
  const p = pairedStudy(paired);
  for (const [i, m] of reliability(rounds, p).entries()) {
    assert.equal(m.groups.length, 6);
    assert.equal(
      m.passed,
      p[i].passed + rounds.reduce((sum, r) => sum + r[i].passed, 0),
    );
    assert.equal(m.groups.flatMap((g) => g.rounds.flat()).length, 36);
    assert.equal(m.stable, m.groups.filter((g) => g.passed === 6).length);
  }
  assert.throws(
    () => judgmentRounds(first, [first, more[0]]),
    /Duplicate trial/,
  );
  assert.throws(() => judgmentRounds(first, more.slice(1)));
  const changed = structuredClone(more);
  changed[1].models[1].cases[0].actions.pop();
  assert.throws(() => judgmentRounds(first, changed));
});

test("contract timeouts distinguish a missing handoff from missing CRM edits", () => {
  const rounds = judgmentRounds(first, more);
  const before = rounds[2][0].rows[2];
  const after = rounds[0][0].rows[3];
  assert.equal(before.verdict, "timeout");
  assert.equal(before.records, false);
  assert.equal(before.steps, 4);
  assert.equal(
    before.actions.every(
      (a) => a.includes('"search"') || a.includes('"inspect"'),
    ),
    true,
  );
  assert.equal(after.verdict, "timeout");
  assert.equal(after.records, true);
  assert.ok(rounds.slice(1).every((r) => r[0].rows[3].passed));
});
