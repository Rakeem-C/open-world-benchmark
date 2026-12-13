import test from "node:test";
import assert from "node:assert/strict";
import trials from "../public/crm-shift-trials.json";
import { shiftInterruptions } from "../src/operations/shift-interruptions";
import { shift } from "../src/operations/shift";
import { replay } from "../src/operations/evaluate";
import { auditStages } from "../src/operations/stage-audit";

test("a saved rollout can still lack its final handoff at a fixed cutoff", () => {
  const source = JSON.stringify(trials);
  const runs = shiftInterruptions(trials);
  assert.ok(runs);
  assert.equal(JSON.stringify(trials), source);
  assert.deepEqual(
    runs.map((team) => team.length),
    [24, 24],
  );
  function at(cap: number) {
    return runs!.map((team) => {
      const reported = team.filter((r) => r.calls <= cap).length;
      const waiting = team.filter((r) =>
        r.waitingForReport.includes(cap),
      ).length;
      return [reported, waiting, team.length - reported - waiting];
    });
  }
  assert.deepEqual(at(0), [
    [0, 0, 24],
    [0, 0, 24],
  ]);
  assert.deepEqual(at(20), [
    [19, 0, 5],
    [13, 6, 5],
  ]);
  assert.deepEqual(at(22), [
    [23, 1, 0],
    [21, 3, 0],
  ]);
  assert.deepEqual(at(23), [
    [24, 0, 0],
    [24, 0, 0],
  ]);
  assert.deepEqual(at(30), at(23));
  assert.deepEqual(
    runs[1].filter((r) => r.waitingForReport.includes(20)).map((r) => r.id),
    ["SHF-04", "SHF-07", "SHF-09", "SHF-11", "SHF-18", "SHF-21"],
  );
  // An independent property of these receipts. Every matching prefix directly
  // precedes the rejected call. Never infer readiness from invalid input itself.
  for (const [i, team] of runs.entries()) {
    for (const [j, r] of team.entries()) {
      const t = trials.models[i].cases[j];
      assert.equal(r.id, t.id);
      assert.equal(r.calls, t.actions.length);
      const rejected = t.actions.at(-1)?.tool === "invalid";
      assert.deepEqual(r.waitingForReport, rejected ? [r.calls - 1] : []);
    }
  }
});

test("a prefix cannot borrow the recorded finish or credit for a later write", () => {
  const task = shift.find((t) => t.id === "SHF-15")!;
  for (const model of trials.models) {
    const attempt = model.cases.find((t) => t.id === task.id)!;
    const { status, summary } = attempt.final;
    assert.equal(status, "blocked");
    const final = { status, summary } as const;
    const lastGood = attempt.actions.length - 1;
    const interrupt = (limit: number) =>
      replay(task, attempt.actions.slice(0, limit), final, false);
    const before = interrupt(lastGood - 1);
    const after = interrupt(lastGood);
    assert.equal(before.passed, false);
    assert.equal(after.passed, false);
    assert.equal(auditStages(task, before).actions, false);
    assert.deepEqual(auditStages(task, after), {
      records: true,
      actions: true,
      handoff: null,
    });
    assert.equal(replay(task, attempt.actions, final).passed, true);
  }
});
