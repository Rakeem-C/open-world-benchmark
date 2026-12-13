import test from "node:test";
import assert from "node:assert/strict";
import data from "../public/crm-resync.json";
import { resync } from "../src/operations/resync";
import { resyncStudy } from "../src/operations/resync-study";
import { parseSuite } from "../scripts/operator-suites";
import { replay } from "../src/operations/evaluate";
test("each rollout receipt independently replays the commit and preserved peer work", () => {
  assert.equal(parseSuite(["--resync"]).scenarios, resync);
  assert.throws(() => parseSuite(["--resync", "--queue"]));
  for (const m of resyncStudy(data)) {
    assert.equal(m.pairs, 3);
    for (const r of m.rows) {
      assert.ok(
        r.commit && r.refreshed && r.delivery && r.reported && r.records,
      );
      assert.equal(r.oppositeState, false);
      assert.equal(r.sent, 2);
      assert.equal(r.delivered, 2);
      assert.deepEqual(r.trace[r.commit - 2].calendar, r.before);
      const changed = r.trace[r.commit - 1].calendar;
      assert.equal(changed.filter((c) => c !== "Free").length, 1);
      assert.ok(changed.every((v, k) => v === "Free" || r.actual[k] === v));
      assert.deepEqual(r.actual, r.target);
    }
  }
  const modified = structuredClone(data);
  modified.models[0].cases[0].actions.pop();
  assert.throws(() => resyncStudy(modified));
});
test("contradictory duplicate keys do not pass even if the final value is correct", () => {
  for (const task of resync) {
    const summary = task.final.summary.replace("{", '{"D71":99,');
    assert.equal(
      replay(task, task.reference, { ...task.final, summary }).passed,
      false,
    );
  }
});
