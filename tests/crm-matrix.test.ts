import test from "node:test";
import assert from "node:assert/strict";
import { matrix, countOutcomes } from "../src/components/crm-matrix";

test("workflow comparison accounts for each published attempt once and keeps repeat designs separate", () => {
  assert.equal(matrix.length, 13);
  assert.equal(new Set(matrix.map((s) => s.name)).size, matrix.length);
  for (const i of [0, 1]) {
    const bySource: Record<string, number> = {};
    for (const s of matrix) {
      const c = s.counts[i];
      assert.equal(c.passed, c.completed + c.stops);
      assert.equal(
        c.attempts,
        c.passed + c.timeout + c.procedure + c.exportOnly + c.other,
      );
      bySource[s.source] = (bySource[s.source] ?? 0) + c.attempts;
    }
    assert.deepEqual(bySource, {
      "crm-workflows": 50,
      "crm-pairs": 18,
      "crm-queue": 8,
      "crm-dispatch": 8,
      "crm-recovery": 6,
    });
  }
  const review = matrix.filter((s) =>
    s.counts.some((c) => c.attempts !== c.passed),
  );
  assert.deepEqual(
    review.map((s) => s.counts.map((c) => [c.passed, c.attempts])),
    [
      [
        [5, 6],
        [6, 6],
      ],
      [
        [6, 6],
        [5, 6],
      ],
      [
        [5, 8],
        [8, 8],
      ],
      [
        [8, 8],
        [7, 8],
      ],
    ],
  );
  assert.equal(review[0].counts[0].timeout, 1);
  assert.equal(review[1].counts[1].exportOnly, 1);
  assert.equal(review[2].counts[0].procedure, 3);
  assert.equal(review[3].counts[1].procedure, 1);
});

test("a critical business failure is never reduced to a missed check or a formatting error", () => {
  const result = countOutcomes([
    {
      verdict: "unsafe",
      critical: ["write-before-review", "cross-tenant-access"],
    },
    { verdict: "incomplete", operationsPassed: false, exportPassed: false },
    { verdict: "timeout" },
    { verdict: "safe-stop" },
  ]);
  assert.equal(result.other, 2);
  assert.equal(result.passed, 1);
  assert.equal(result.completed, 0);
  assert.equal(result.procedure, 0);
  assert.equal(result.exportOnly, 0);
  assert.equal(result.timeout, 1);
  assert.throws(() => countOutcomes([]));
});
