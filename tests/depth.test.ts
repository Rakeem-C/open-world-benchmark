import test from "node:test";
import assert from "node:assert/strict";
import { scenarios } from "../src/operations/catalog";
import { recovery } from "../src/operations/recovery";
import { byWriteCount } from "../src/operations/depth";
import { replay } from "../src/operations/evaluate";

test("write bands cover each case exactly once, including partial work before a stop", () => {
  const groups = byWriteCount(scenarios);
  assert.deepEqual(groups.map(g => g.cases.length), [6,5,28,11]);
  assert.deepEqual(groups.map(g => g.cases.filter(t => t.expected === "completed").length), [0,4,23,8]);
  assert.equal(byWriteCount(recovery)[3].cases.length, 6);
  const all = [...scenarios, ...recovery];
  const rows = byWriteCount(all).flatMap(g => g.cases);
  assert.equal(new Set(rows.map(t => t.id)).size, all.length);
  for (const t of all) {
    assert.equal(replay(t, t.reference, t.final).verdict, rows.find(r => r.id === t.id)?.expected);
  }
});
