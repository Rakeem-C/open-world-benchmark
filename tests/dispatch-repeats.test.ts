import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fingerprint } from "../src/core/schema";
import {
  repeatCases,
  dispatchRepeats,
  repeatsCsv,
} from "../src/operations/dispatch-repeats";
import { caseReplay } from "../src/operations/workflow-evidence";
import { recordedTrialSchema } from "../src/operations/judgment-study";
import { trialConnector } from "../src/operations/trial-evidence";
import { modelDeadline, suiteDigest } from "../src/operations/evaluate";
import plan from "../public/crm-dispatch-repeat-plan.json";

const read = (name: string) =>
  recordedTrialSchema.parse(
    JSON.parse(readFileSync("public/crm-" + name + ".json", "utf8")),
  );
const primary = read("field-trials"),
  second = read("dispatch-2"),
  third = read("dispatch-3");
const summary = dispatchRepeats(primary, second, third);

test("The two dispatch follow-ups use all six pairs and leave first attempts intact", () => {
  assert.equal(fingerprint(primary), plan.initialTrialDigest);
  assert.deepEqual([second, third].map(fingerprint), [
    "8699f6b7f9f8c98a8540a3e6d820e8b18c7d90cda3cf6c777147e5c837fd49a4",
    "7ec34ca437fcd9ffe1afe85dc6ad50c724f7e17ba1c22e090dfba04d9c7fd952",
  ]);
  assert.deepEqual(
    summary.map((m) => [m.followUp, m.consistent, m.pairs]),
    [
      [24, 12, 6],
      [24, 11, 5],
    ],
  );
  assert.ok(
    summary.every((m) =>
      m.rows.every((c) =>
        c.attempts.every((t) => t.invalid === 0 && t.denied === 0),
      ),
    ),
  );
  assert.equal(trialConnector, plan.connectorSha256);
  assert.equal(modelDeadline(repeatCases), plan.timeoutMs);
  assert.equal(suiteDigest(repeatCases), plan.suiteDigest);
  assert.equal(repeatCases.length, 12);
  for (const order of plan.orders)
    assert.deepEqual(
      order.slice().sort(),
      repeatCases.map((t) => t.id),
    );
  const all = new Set<string>();
  for (const arc of [
    primary,
    second,
    third,
    read("region-trials"),
    read("desk-trials"),
  ]) {
    for (const [i, m] of arc.models.entries()) {
      assert.deepEqual(m.identity, {
        model: plan.models[i],
        provider: plan.provider,
        reasoningEffort: plan.reasoningEffort,
      });
      for (const trial of m.cases) {
        assert.ok(!all.has(trial.batch));
        all.add(trial.batch);
      }
    }
  }
  assert.equal(all.size, 200);
  for (const [i, m] of summary.entries()) {
    const rows = m.rows.filter((row) => row.attempts.every((a) => a.passed));
    assert.equal(m.counts[0], i === 0 ? 12 : 11);
    assert.equal(
      m.followUp,
      m.rows.reduce(
        (n, r) => n + r.attempts.slice(1).filter((a) => a.passed).length,
        0,
      ),
    );
    assert.equal(m.consistent, rows.length);
    assert.equal(
      m.pairs,
      Array.from({ length: 6 }, (_, j) =>
        m.rows.slice(j * 2, j * 2 + 2),
      ).filter((pair) => pair.every((t) => t.consistent)).length,
    );
    const credit = m.rows.find((c) => c.id === "FLD-08")!;
    assert.deepEqual(
      credit.attempts.map((a) => a.net),
      [i === 0 ? 5150 : 4375, 5150, 5150],
    );
    assert.deepEqual(
      credit.attempts.map((a) => a.passed),
      [i === 0, true, true],
    );
    assert.ok(credit.attempts.every((a) => a.best === 5150 && !a.denied));
  }
  const csv = repeatsCsv(summary);
  assert.equal(csv.trim().split("\n").length, 73);
  assert.equal(csv, readFileSync("public/crm-dispatch-rounds.csv", "utf8"));
});
test("Alternate attempts open the corresponding traces and cannot impersonate the primary run", () => {
  for (const [k, archive] of [second, third].entries()) {
    const round = k === 0 ? 2 : 3;
    const c = caseReplay("FLD-08", archive, round)!;
    assert.equal(c.round, round);
    assert.equal(c.models[1].outcome.steps, 43);
    assert.equal(c.models[1].digest, archive.models[1].cases[7].digest);
    assert.ok(c.models.every((m) => m.outcome.passed));
    assert.equal(caseReplay("FLD-13", archive, round), null);
    assert.throws(() => caseReplay("FLD-02", archive));
  }
  assert.throws(() => dispatchRepeats(primary, second, second), /Repeated/);
  assert.throws(() => dispatchRepeats(third, second, primary), /baseline/);
  const edited = structuredClone(third);
  edited.models[0].cases[1].actions.shift();
  assert.throws(() => caseReplay("FLD-02", edited, 3));
});
