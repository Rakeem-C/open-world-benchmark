import test from "node:test";
import assert from "node:assert/strict";
import {
  matrix,
  countOutcomes,
  scoreTargets,
} from "../src/components/crm-matrix";

test("workflow comparison accounts for each published attempt once and keeps repeat designs separate", () => {
  assert.equal(matrix.length, 17);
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
      "crm-meeting": 8,
      "crm-portfolio": 6,
      "crm-judgment": 6,
      "crm-judgment-repeats": 12,
    });
  }
  const review = matrix.filter((s) =>
    s.counts.some((c) => c.attempts !== c.passed),
  );
  assert.deepEqual(
    review
      .filter((s) => !s.source.startsWith("crm-judgment"))
      .map((s) => s.counts.map((c) => [c.passed, c.attempts])),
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
  assert.equal(
    review.find((s) => s.source === "crm-judgment")!.counts[0].timeout,
    1,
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

test("reference bands separate execution from stops and keep failed attempts in their assigned group", () => {
  for (const [i, expected] of [
    [0, [54, 34, 25, 19]],
    [1, [56, 35, 27, 19]],
  ] as const) {
    const sum = { totals: [0, 0, 0, 0], extended: [0, 0, 0, 0] };
    for (const row of matrix) {
      const scores = row.targets?.[i];
      if (row.source === "crm-pairs" || row.source === "crm-judgment-repeats") {
        assert.equal(row.targets, null);
        continue;
      }
      assert.ok(scores);
      assert.equal(
        scores.totals.finish + scores.totals.hold,
        row.counts[i].attempts,
      );
      assert.equal(
        scores.totals.finished + scores.totals.held,
        row.counts[i].passed,
      );
      for (const b of ["totals", "extended"] as const) {
        const s = scores[b];
        [s.finish, s.finished, s.hold, s.held].forEach(
          (v, j) => (sum[b][j] += v),
        );
      }
    }
    assert.deepEqual(sum.totals, [56, expected[0], 36, expected[1]]);
    assert.deepEqual(sum.extended, [27, expected[2], 20, expected[3]]);
  }
  assert.throws(
    () => scoreTargets([{ verdict: "completed", id: "missing" }]),
    /Missing public/,
  );
  assert.deepEqual(
    scoreTargets([{ verdict: "timeout", id: "DSP-01" }]).extended.finish +
      scoreTargets([{ verdict: "timeout", id: "DSP-01" }]).extended.hold,
    1,
  );
});
