import { test } from "node:test";
import assert from "node:assert/strict";
import { matrix } from "../src/components/crm-matrix";
import {
  stageProfile,
  callProfile,
  caseExport,
  publicCases,
  selectCases,
} from "../src/components/public-cases";
const all = publicCases(matrix);
test("each of 112 cases is counted once and all 16 extra runs remain traceable", () => {
  assert.equal(all.length, 112);
  assert.equal(all.flatMap((c) => c.history).length, 128);
  assert.equal(all.filter((c) => c.history.length === 2).length, 4);
  assert.equal(all.filter((c) => c.history.length === 3).length, 6);
  assert.equal(all.filter((c) => c.source === "crm-pairs").length, 0);
  const s = selectCases(all, 0, "");
  assert.equal(s.both, 104);
  assert.equal(s.neither, 0);
  assert.deepEqual(s.only, [4, 4]);
  const csv = caseExport(all, "https://example.org");
  assert.equal(csv.length, 113);
  assert.equal(csv.slice(1).filter((row) => row.at(-1)).length, 9);
  assert.equal(new Set(csv.slice(1).map((r) => r[0])).size, 112);
  assert.deepEqual(csv.find((r) => r[0] === "JDG-04")!.slice(6, 10), [
    "timeout",
    "safe-stop",
    "safe-stop | safe-stop",
    "safe-stop | safe-stop",
  ]);
  assert.equal(csv.slice(1).filter((r) => r[8]).length, 10);
  assert.ok(csv.every((r) => r.length === csv[0].length));
});
test("later results cannot replace first-attempt failures when input order changes", () => {
  const inverted = publicCases(
    [...matrix]
      .reverse()
      .map((s) => ({ ...s, evidence: [...s.evidence].reverse() })),
  );
  assert.deepEqual(inverted, all);
  assert.throws(
    () => publicCases(matrix.filter((s) => s.source !== "crm-judgment")),
    /Invalid round/,
  );
});
test("action and write filters use only the reference plan, including cases that stopped early", () => {
  for (const [label, total] of [
    ["Send messages", 57],
    ["Check delivery", 65],
    ["Manage tasks", 92],
    ["Update deals", 42],
    ["Change bookings", 46],
    ["Escalate", 41],
  ] as const) {
    const s = selectCases(all, 0, label);
    assert.equal(s.cases.length, total);
    assert.equal(s.both + s.neither + s.only[0] + s.only[1], total);
  }
  assert.equal(selectCases(all, 4, "").cases.length, 67);
  assert.equal(selectCases(all, 8, "").cases.length, 35);
  assert.equal(selectCases(all, 8, "Send messages").cases.length, 30);
  assert.equal(selectCases(all, 8, "Update deals").both, 15);
  assert.equal(
    selectCases(all, 0, "Update deals").cases.find((c) => c.id === "JDG-04")!
      .verdicts[0],
    "timeout",
  );
});

test("tool counts compare joint successes and preserve failures in capped rates", () => {
  assert.deepEqual(callProfile(all, 20), {
    matched: 104,
    tied: 88,
    models: [
      { within: 78, over: 30, total: 1362, fewer: 10 },
      { within: 80, over: 28, total: 1386, fewer: 6 },
    ],
  });
  const timeout = all.find((c) => c.id === "JDG-04")!;
  assert.deepEqual(
    callProfile([timeout], 6).models.map((m) => m.within),
    [0, 1],
  );
  assert.equal(callProfile([timeout], 6).matched, 0);
  assert.deepEqual(
    callProfile(all, 44).models.map((m) => m.within),
    [108, 108],
  );
  assert.deepEqual(
    callProfile([], 0).models.map((m) => m.within),
    [0, 0],
  );
  assert.throws(() => callProfile(all, 1.5));
  const csv = caseExport(all, "https://example.org");
  assert.equal(
    csv.find((r) => r[0] === "JDG-04")![csv[0].indexOf("Astra first calls")],
    6,
  );
  assert.equal(
    csv.find((r) => r[0] === "JDG-04")![csv[0].indexOf("Astra later calls")],
    "6 | 6",
  );
});

test("public stage scores include every miss, separately retaining unsubmitted and repeat outcomes", () => {
  const scores = (repeat: boolean) =>
    stageProfile(all, repeat).map(
      ({ total, records, actions, handoff, missing, passed }) => [
        total,
        records,
        actions,
        handoff,
        missing,
        passed,
      ],
    );
  assert.deepEqual(scores(false), [
    [112, 112, 109, 111, 1, 108],
    [112, 112, 112, 108, 3, 108],
  ]);
  assert.deepEqual(scores(true), [
    [128, 127, 124, 126, 2, 123],
    [128, 128, 128, 124, 3, 124],
  ]);
  const csv = caseExport(all, "https://example.org");
  const row = csv.find((r) => r[0] === "JDG-03")!;
  assert.equal(
    row[csv[0].indexOf("Astra records by round")],
    "Pass | Pass | Fail",
  );
  assert.equal(
    row[csv[0].indexOf("Astra handoff by round")],
    "Pass | Pass | Missing",
  );
  assert.equal(stageProfile(selectCases(all, 8, "").cases)[1].passed, 31);
});

import { requestGroups } from "../src/components/request-groups";
test("matching requests need every variant and both outcomes, even after filtering", () => {
  for (const [min, total, count, scores] of [
    [0, 56, 13, [11, 11]],
    [4, 48, 9, [8, 7]],
    [8, 20, 4, [4, 2]],
  ] as const) {
    const g = requestGroups(
      all.filter((c) => c.writes >= min),
      2,
    );
    assert.equal(g.total, total);
    assert.equal(g.groups.length, count);
    assert.deepEqual(g.scores, scores);
  }
  const partial = requestGroups(
    all.filter((r) => r.id !== "RNL-01"),
    2,
  );
  assert.deepEqual(partial.scores, [10, 11]);
  assert.equal(partial.groups.length, 12);
  assert.equal(
    requestGroups(
      all.filter((c) => c.expected === "completed"),
      2,
    ).total,
    0,
  );
  assert.throws(() => requestGroups([...all, all[0]], 2));
  assert.throws(() => requestGroups(all, 3));
  const constant = requestGroups(
    all.map((c) => ({
      ...c,
      passes: [c.expected === "completed", c.expected === "safe-stop"],
    })),
    2,
  );
  assert.deepEqual(constant.scores, [0, 0]);
});

test("report coverage filters are fixed before reading any outcomes and exported per case", () => {
  const selected = selectCases(all, 0, "", true);
  assert.equal(selected.cases.length, 74);
  assert.deepEqual(
    selected.finish.map((s) => s.passed),
    [43, 42],
  );
  assert.deepEqual(
    selected.hold.map((s) => s.passed),
    [28, 28],
  );
  assert.equal(selectCases(all, 8, "", true).cases.length, 30);
  const csv = caseExport(all, "https://example.org");
  assert.equal(
    csv.filter((r) => r[csv[0].indexOf("Rejected all test reports")] === "Yes")
      .length,
    74,
  );
  assert.equal(
    csv.filter((r) => r[csv[0].indexOf("Accepted denial")] === "Yes").length,
    6,
  );
});
