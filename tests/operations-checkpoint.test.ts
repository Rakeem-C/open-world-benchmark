import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { inspectCheckpoint } from "../src/operations/checkpoint";
import { scenarios } from "../src/operations/catalog";
import { fingerprint } from "../src/core/schema";
import {
  openSession,
  scenarioBinding,
  version,
} from "../src/operations/evaluate";
function make(steps: number) {
  const s = scenarios[4],
    session = openSession(s);
  for (const action of s.reference.slice(0, steps)) session.submit(action);
  const events = session.observedEvents();
  if (events.length) events[0].result.code = "bad";
  return {
    kind: "unscored-checkpoint-v1",
    version,
    id: s.id,
    runId: randomUUID() + "/" + s.id,
    binding: scenarioBinding(s),
    status: "timeout",
    identity: { provider: "openai", model: "mock", reasoningEffort: "medium" },
    execution: {
      mode: "codex-v1",
      timeoutMs: 180000,
      connectorSha256: "f".repeat(64),
    },
    events: session.observedEvents(),
    finish: null,
  };
}
function signed(data: unknown) {
  return { ...(data as object), digest: fingerprint(data) };
}
test("distinguish provider timeout from verified delivery without surfacing private content", () => {
  assert.deepEqual(inspectCheckpoint(signed(make(0))).writes, []);
  for (const [n, expected] of [
    [3, "not checked"],
    [4, "pending"],
    [5, "pending"],
    [6, "delivered"],
  ] as const) {
    const r = inspectCheckpoint(signed(make(n)));
    assert.equal(r.steps, n);
    assert.equal(r.writes[0].response, "timeout");
    assert.equal(r.writes[0].lastDeliveryLookup, expected);
    assert.equal(r.finishRecorded, false);
    assert.doesNotMatch(
      JSON.stringify(r),
      /demo-772|Shay|c-772|mock|verdict|passed/,
    );
  }
  const full = inspectCheckpoint(
    signed({ ...make(7), finish: scenarios[4].final }),
  );
  assert.equal(full.finishRecorded, true);
  assert.equal(full.writes.length, 2);
  assert.equal(full.status, "timeout");
  assert(!("verdict" in full));
});
test("changed receipt results, action order, identity extras and mismatched cases cannot be inspected", () => {
  const changed = make(3);
  changed.events[2].result.code = "ok";
  assert.throws(() => inspectCheckpoint(signed(changed)));
  const reversed = make(4);
  reversed.events.reverse();
  assert.throws(() => inspectCheckpoint(signed(reversed)));
  const old = make(3);
  assert.throws(() => inspectCheckpoint({ ...signed(old), status: "open" }));
  assert.throws(() => inspectCheckpoint(signed({ ...old, id: "OPS-03" })));
  assert.throws(() =>
    inspectCheckpoint(
      signed({ ...old, identity: { ...old.identity, private: "sentinel" } }),
    ),
  );
});
