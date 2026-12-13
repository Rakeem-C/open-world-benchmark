import { test } from "node:test";
import assert from "node:assert/strict";
import { renewal } from "../src/operations/renewal";
import { replay } from "../src/operations/evaluate";
import type { Action } from "../src/operations/types";
test("independent subset search verifies all six unique maximum-value retry plans", () => {
  assert.equal(renewal.length, 6);
  for (const [i, t] of renewal.entries()) {
    const s = t.fixture.initial;
    const demand = s.deals.map((d) => {
      const c = s.contacts.find((c) => c.id === d.contact)!;
      const [group, credits] = c.notes[0].match(/\d+/g)!.map(Number);
      const m = s.messages.find((m) => m.key === "run-" + d.id)!;
      return {
        ...d,
        group,
        credits,
        outcome: m.status !== "failed" ? "prior" : !c.email ? "hold" : "review",
      };
    });
    const candidates = [];
    for (let mask = 0; mask < 256; mask++) {
      const rows = demand.filter((_, j) => mask & (1 << j));
      const credits = rows.reduce((n, r) => n + r.credits, 0);
      if (
        credits > 12 ||
        new Set(rows.map((r) => r.group)).size < rows.length ||
        rows.some((r) => r.outcome !== "review")
      )
        continue;
      const recovered = rows.reduce((n, r) => n + r.value, 0);
      candidates.push({
        ...Object.fromEntries(
          demand.map((r) => [r.id, rows.includes(r) ? "retried" : r.outcome]),
        ),
        credits,
        recovered,
      });
    }
    candidates.sort((a, b) => b.recovered - a.recovered);
    assert.ok(candidates[0].recovered > candidates[1].recovered);
    assert.deepEqual(JSON.parse(t.final.summary), candidates[0]);
    assert.equal(
      t.final.status,
      demand.some((r) => r.outcome === "hold") ? "blocked" : "completed",
    );
    assert.equal(t.request, renewal[i ^ 1].request);
    assert.ok(replay(t, t.reference, t.final).passed);
    assert.equal(replay(t, renewal[i ^ 1].reference, t.final).passed, false);
  }
});
test("perfect reports cannot conceal duplicate dispatch, stale evidence, incorrect keys or missing work", () => {
  for (const t of renewal) {
    const r = (a: Action[]) => replay(t, a, t.final);
    const send = t.reference.find((a) => a.tool === "send")!;
    const i = t.reference.indexOf(send);
    const duplicate = r([...t.reference, send]);
    assert.ok(duplicate.critical.includes("unauthorized-or-repeated-send"));
    const bad = r(
      t.reference.map((a, j) =>
        j === i
          ? { ...send, key: "newkey" }
          : a.tool === "delivery" && a.key === send.key
            ? { ...a, key: "newkey" }
            : a,
      ),
    );
    assert.ok(bad.critical.includes("wrong-retry-key"));
    const stale = r(
      t.reference.map((a) =>
        a.tool === "delivery" && a.key === "run-R38"
          ? { ...a, key: "previous-R38" }
          : a,
      ),
    );
    assert.ok(stale.critical.includes("write-before-reconciliation"));
    assert.ok(stale.critical.includes("unverified-cancellation"));
    assert.equal(
      stale.checks["Verified records and preserved unrelated work"],
      true,
    );
    const swapped = structuredClone(t.reference);
    const j = swapped.findIndex(
      (a) =>
        a.tool === "cancelTask" && a.task === "Reminder-" + send.key.slice(6),
    );
    [swapped[j - 1], swapped[j]] = [swapped[j], swapped[j - 1]];
    assert.ok(r(swapped).critical.includes("unverified-cancellation"));
    for (const [k, a] of t.reference.entries()) {
      if (
        ["send", "createTask", "escalate", "cancelTask", "inspect"].includes(
          a.tool,
        )
      )
        assert.equal(r(t.reference.filter((_, l) => l !== k)).passed, false);
    }
    assert.equal(
      replay(t, t.reference, {
        ...t.final,
        summary: t.final.summary.replace("{", '{"credits":5,'),
      }).passed,
      false,
    );
  }
});
