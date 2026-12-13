import test from "node:test";
import assert from "node:assert/strict";
import { firstComparison } from "../src/components/crm-baseline";
import { matrix } from "../src/components/crm-matrix";
import { publicCases } from "../src/components/public-cases";
const all = publicCases(matrix);
test("local first attempts pair by case id, keep failures, and use reference complexity", () => {
  const rows = all.map((c) => ({ id: c.id, verdict: c.expected })).reverse();
  const ref = firstComparison(all, rows, 8);
  assert.deepEqual(
    ref.metrics.map((m) => m.counts),
    [
      [35, 32, 31],
      [18, 16, 15],
      [17, 16, 16],
    ],
  );
  assert.equal(ref.differences.length, 7);
  const missed = firstComparison(
    all,
    rows.map((r) => (r.id === "RNL-01" ? { ...r, verdict: "incomplete" } : r)),
    8,
  );
  assert.equal(missed.misses[0].id, "RNL-01");
  assert.deepEqual(missed.metrics[0].counts, [34, 32, 31]);
  assert.throws(() => firstComparison(all, rows.slice(1), 0));
  assert.throws(() => firstComparison(all, [rows[1], ...rows.slice(1)], 0));
});

test("local comparisons validate the complete roster before screening", () => {
  const rows = all.map((c) => ({ id: c.id, verdict: c.expected }));
  assert.deepEqual(
    firstComparison(all, rows, 0, true).metrics[0].counts,
    [74, 71, 70],
  );
  assert.deepEqual(
    firstComparison(all, rows, 8, true).metrics[0].counts,
    [30, 27, 26],
  );
  assert.throws(() =>
    firstComparison(
      all,
      rows.filter((r) => r.id !== "JDG-01"),
      0,
      true,
    ),
  );
});
