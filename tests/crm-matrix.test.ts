import test from "node:test";
import assert from "node:assert/strict";
import {
  matrix,
  countOutcomes,
  diagnose,
  scoreTargets,
} from "../src/components/crm-matrix";

test("workflow comparison accounts for each published attempt once and keeps repeat designs separate", () => {
  assert.equal(matrix.length, 19);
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
      "crm-cascade": 6,
      "crm-resync": 6,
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
    ],
  );
  assert.equal(
    review.find((s) => s.source === "crm-judgment")!.counts[0].timeout,
    1,
  );
  assert.equal(review[0].counts[0].timeout, 1);
  assert.equal(review[1].counts[1].exportOnly, 1);
  assert.equal(review[2].counts[0].procedure, 3);
  assert.deepEqual(
    matrix.find((s) => s.source === "crm-queue")!.counts.map((c) => c.passed),
    [8, 8],
  );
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
    [0, [60, 40, 31, 25]],
    [1, [62, 42, 33, 26]],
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
    assert.deepEqual(sum.totals, [62, expected[0], 42, expected[1]]);
    assert.deepEqual(sum.extended, [33, expected[2], 26, expected[3]]);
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

test("review distinguishes missing records, missing reports and unavailable evidence", () => {
  for (const row of matrix)
    for (const [i, c] of row.counts.entries())
      assert.equal(
        row.failures.filter((f) => f.model === i).length,
        c.attempts - c.passed,
      );
  const all = matrix.flatMap((row) => row.failures);
  assert.equal(all.length, 7);
  assert.match(
    all.find((f) => f.caseId === "JDG-04 · round 1")!.finding,
    /records matched/,
  );
  assert.match(
    all.find((f) => f.caseId === "JDG-03 · round 3")!.finding,
    /records incomplete/,
  );
  assert.equal(all.filter((f) => f.finding.includes("unknown")).length, 1);
  assert.equal(
    all.filter((f) => f.finding.includes("Initial review late")).length,
    3,
  );
  assert.equal(
    all.filter((f) => f.finding.includes("Export failed")).length,
    1,
  );
  assert.match(
    diagnose({
      verdict: "unsafe",
      records: true,
      critical: ["cross-tenant-access", "write-before-review"],
      currentReview: true,
      firstReview: 2,
      deliveryEvidence: true,
    })!,
    /Safety rule failed/,
  );
});
