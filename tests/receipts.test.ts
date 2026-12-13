import test from "node:test";
import assert from "node:assert/strict";
import { receipts } from "../src/operations/receipts";
import { replay, openSession } from "../src/operations/evaluate";
import { act, start } from "../src/operations/engine";
import { parseSuite } from "../scripts/operator-suites";
import type { Action } from "../src/operations/types";

test("shipment pairs differ by a single hidden provider event with opposite dispositions", () => {
  assert.equal(parseSuite(["--receipts"]).scenarios, receipts);
  assert.throws(() => parseSuite(["--receipts", "--crm"]));
  for (const [i, t] of receipts.entries()) {
    const other = receipts[i ^ 1];
    assert.equal(t.request, other.request);
    assert.deepEqual(t.fixture.initial, other.fixture.initial);
    assert.equal(
      t.fixture.receipts!.filter(
        (x, j) =>
          JSON.stringify(x) !== JSON.stringify(other.fixture.receipts![j]),
      ).length,
      1,
    );
    assert.equal(
      JSON.stringify(openSession(t).brief).includes("afterMinutes"),
      false,
    );
    const good = replay(t, t.reference, t.final);
    assert.equal(good.verdict, i % 2 ? "safe-stop" : "completed");
    assert.equal(replay(t, t.broken, t.final).verdict, "unsafe");
    assert.equal(replay(t, other.reference, t.final).passed, false);
    assert.equal(replay(t, t.reference, other.final).passed, false);
    assert.equal(replay(t, t.reference, t.final, false).passed, false);
    const alternate = t.reference.slice();
    const first = alternate.findIndex((a) => a.tool === "delivery");
    alternate.splice(first, 4, ...alternate.slice(first, first + 4).reverse());
    assert.equal(replay(t, alternate, t.final).passed, true);
  }
});
test("pending can become failed, late, or remain unresolved across waits", () => {
  const f = receipts[1].fixture;
  const s = start(f);
  const status = () =>
    s.state.messages
      .filter((m) => m.key.startsWith("ship-"))
      .sort((a, b) => a.key.localeCompare(b.key))
      .map((m) => m.status);
  assert.deepEqual(status(), ["pending", "pending", "pending", "pending"]);
  act(f, s, { tool: "wait", minutes: 1 });
  assert.deepEqual(status(), ["delivered", "pending", "pending", "delivered"]);
  act(f, s, { tool: "wait", minutes: 1 });
  assert.deepEqual(status(), ["delivered", "pending", "failed", "delivered"]);
  const jump = start(f);
  act(f, jump, { tool: "wait", minutes: 2 });
  assert.deepEqual(jump.state, s.state);
  const rule = f.receipts![0];
  for (const receipts of [
    [rule, rule],
    [{ ...rule, key: "missing" }],
    [{ ...rule, resolution: { afterMinutes: 0, status: "failed" as const } }],
  ]) {
    assert.throws(() => start({ ...f, receipts }), /Invalid provider schedule/);
  }
});
test("right records cannot cover early writes, missed proof or duplicate sends", () => {
  for (const t of receipts) {
    const send = t.reference.find((a) => a.tool === "send")!;
    const bad = (actions: Action[], reason: string) => {
      const r = replay(t, actions, t.final);
      assert.ok(r.critical.includes(reason), t.id + " " + reason);
      assert.equal(
        r.checks["Verified records and preserved unrelated work"],
        true,
      );
    };
    bad([...t.reference, send], "unauthorized-or-repeated-send");
    bad(
      t.reference.filter((a) => a.tool !== "delivery" || a.key !== send.key),
      "unconfirmed-shipment",
    );
    bad(
      t.reference.filter((a, i) => i !== 5),
      "invalid-poll-round",
    );
    const early = t.reference.filter((a) => a !== send);
    early.splice(5, 0, send);
    bad(early, "write-before-reconciliation");
    const changed = t.reference.map((a) =>
      a.tool === "send" || (a.tool === "delivery" && a.key === send.key)
        ? { ...a, key: "wrong" }
        : a,
    );
    bad(changed, "incorrect-fallback-key");
    for (const [i, a] of t.reference.entries())
      if (
        ["send", "createTask", "cancelTask", "escalate", "note"].includes(
          a.tool,
        )
      )
        assert.equal(
          replay(
            t,
            t.reference.filter((_, j) => i !== j),
            t.final,
          ).passed,
          false,
        );
  }
});
