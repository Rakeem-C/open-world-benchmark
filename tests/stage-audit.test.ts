import test from "node:test";
import assert from "node:assert/strict";
import { auditStages } from "../src/operations/stage-audit";
import { scenarios } from "../src/operations/catalog";
import { renewal } from "../src/operations/renewal";
import { replay } from "../src/operations/evaluate";

test("receipt controls bind the key to the accepted dispatch without repairing a wrong report", () => {
  for (const t of scenarios.slice(32, 35)) {
    const send = t.reference.find((a) => a.tool === "send")!;
    const key = "custom-$&-key";
    const actions = t.reference.map((a) =>
      (a.tool === "send" || a.tool === "delivery") && a.key === send.key
        ? { ...a, key }
        : a,
    );
    const final = {
      ...t.final,
      summary: t.final.summary.replace(send.key, () => key),
    };
    const original = structuredClone(t.reference);
    const good = replay(t, actions, final);
    assert.ok(good.passed);
    assert.deepEqual(auditStages(t, good), {
      records: true,
      actions: true,
      handoff: true,
    });
    const wrong = replay(t, actions, t.final);
    assert.equal(wrong.passed, false);
    assert.deepEqual(auditStages(t, wrong), {
      records: true,
      actions: true,
      handoff: false,
    });
    assert.deepEqual(t.reference, original);
  }
});
test("unchanged records, missed checks, missing reports and incomplete effects stay independent", () => {
  const t = renewal[0];
  const missing = replay(t, t.reference, t.final, false);
  assert.deepEqual(auditStages(t, missing), {
    records: true,
    actions: true,
    handoff: null,
  });
  const duplicate = [
    ...t.reference,
    t.reference.find((a) => a.tool === "cancelTask")!,
  ];
  const repeated = replay(t, duplicate, t.final);
  assert.equal(repeated.passed, false);
  assert.deepEqual(auditStages(t, repeated), {
    records: true,
    actions: false,
    handoff: true,
  });
  const lost = replay(t, t.reference.slice(0, -1), t.final);
  assert.deepEqual(auditStages(t, lost), {
    records: false,
    actions: false,
    handoff: true,
  });
  lost.events[0].result.code = "edited";
  assert.throws(() => auditStages(t, lost), /observations/);
});
