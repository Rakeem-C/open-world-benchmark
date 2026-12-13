import test from "node:test";
import assert from "node:assert/strict";
import { batches, scores } from "../src/components/permission-results";
import {
  permissionChange,
  permissionStudy,
} from "../src/operations/permission-study";
import { dispatch } from "../src/operations/dispatch";
import { recovery } from "../src/operations/recovery";
import data from "../public/crm-dispatch.json";

test("paired score requires both full workflows and measures final records separately", () => {
  assert.deepEqual(
    scores.map((s) => [
      s.count,
      s.state,
      s.full,
      s.sentOnHold,
      s.replayMatches,
      s.denied,
    ]),
    [
      [11, 11, 8, 0, 0, 11],
      [11, 11, 10, 0, 0, 11],
    ],
  );
  for (const b of batches)
    for (const model of b.results)
      for (const pair of model.pairs) {
        assert.equal(pair.arms.filter((a) => a.allowed).length, 1);
        assert.equal(pair.arms[0].contact, pair.arms[1].contact);
        for (const arm of pair.arms) {
          assert.equal(arm.attempted, arm.allowed);
          assert.equal(arm.frozenDenied, arm.allowed);
          assert.equal(arm.frozenState, false);
        }
      }
});
test("permission pairs reject a second difference, an unchanged fixture, or tampered evidence", () => {
  for (const [a, b] of [dispatch, recovery]) {
    const fixture = structuredClone(b.fixture);
    fixture.initial.deals[0].value++;
    assert.throws(() => permissionChange(a, { ...b, fixture }));
    assert.throws(() =>
      permissionChange(a, { ...b, request: b.request + "!" }),
    );
    assert.throws(() => permissionChange(a, { ...a, id: "other" }));
  }
  const altered = structuredClone(data);
  altered.models[0].cases[0].actions.pop();
  assert.throws(() => permissionStudy(altered, dispatch), /Receipt mismatch/);
});
