import test from "node:test";
import assert from "node:assert/strict";
import data from "../public/crm-cascade.json";
import { cascadeStudy } from "../src/operations/cascade-study";
import { parseSuite } from "../scripts/operator-suites";
import { cascade } from "../src/operations/cascade";
test("linked scheduling receipts replay, reject tampering and expose actual booked value", () => {
  assert.equal(parseSuite(["--cascade"]).scenarios, cascade);
  assert.throws(() => parseSuite(["--cascade", "--dispatch"]));
  for (const m of cascadeStudy(data)) {
    assert.deepEqual(
      m.rows.map((r) => r.optimum),
      [21500, 16000, 18500, 19500, 23000, 12000],
    );
    for (const r of m.rows) {
      assert.equal(r.steps, r.trace.length);
      if (r.passed) {
        assert.deepEqual(r.actual, r.target);
        assert.equal(r.total, r.optimum);
        assert.ok(r.records);
      }
    }
  }
  const copy = structuredClone(data);
  copy.models[1].cases[0].actions.pop();
  assert.throws(() => cascadeStudy(copy));
  const moved = structuredClone(data);
  moved.models[0].cases.reverse();
  assert.throws(() => cascadeStudy(moved));
});
