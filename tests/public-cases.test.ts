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
test("each of 106 cases is counted once and all 16 extra runs remain traceable", () => {
  assert.equal(all.length, 106);
  assert.equal(all.flatMap((c) => c.history).length, 122);
  assert.equal(all.filter((c) => c.history.length === 2).length, 4);
  assert.equal(all.filter((c) => c.history.length === 3).length, 6);
  assert.equal(all.filter((c) => c.source === "crm-pairs").length, 0);
  const s = selectCases(all, 0, "");
  assert.equal(s.both, 99);
  assert.equal(s.neither, 0);
  assert.deepEqual(s.only, [3, 4]);
  const csv = caseExport(all, "https://example.org");
  assert.equal(csv.length, 107);
  assert.equal(csv.slice(1).filter((row) => row.at(-1)).length, 8);
  assert.equal(new Set(csv.slice(1).map((r) => r[0])).size, 106);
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
    ["Send messages", 51],
    ["Check delivery", 59],
    ["Manage tasks", 86],
    ["Update deals", 42],
    ["Change bookings", 46],
    ["Escalate", 40],
  ] as const) {
    const s = selectCases(all, 0, label);
    assert.equal(s.cases.length, total);
    assert.equal(s.both + s.neither + s.only[0] + s.only[1], total);
  }
  assert.equal(selectCases(all, 4, "").cases.length, 61);
  assert.equal(selectCases(all, 8, "").cases.length, 29);
  assert.equal(selectCases(all, 8, "Send messages").cases.length, 24);
  assert.equal(selectCases(all, 8, "Update deals").both, 15);
  assert.equal(
    selectCases(all, 0, "Update deals").cases.find((c) => c.id === "JDG-04")!
      .verdicts[0],
    "timeout",
  );
});

test("tool counts compare joint successes and preserve failures in capped rates", () => {
  assert.deepEqual(callProfile(all, 20), {
    matched: 99,
    tied: 84,
    models: [
      { within: 78, over: 24, total: 1222, fewer: 10 },
      { within: 80, over: 23, total: 1247, fewer: 5 },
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
    [102, 103],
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
    [106, 106, 103, 105, 1, 102],
    [106, 106, 106, 103, 3, 103],
  ]);
  assert.deepEqual(scores(true), [
    [122, 121, 118, 120, 2, 117],
    [122, 122, 122, 119, 3, 119],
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
  assert.equal(stageProfile(selectCases(all, 8, "").cases)[1].passed, 26);
});

import { requestGroups } from "../src/components/request-groups";
test("matching requests need every variant and both outcomes, even after filtering", () => {
  for (const [min, total, count, scores] of [
    [0, 50, 12, [10, 11]],
    [4, 42, 8, [7, 7]],
    [8, 14, 3, [3, 2]],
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
  assert.deepEqual(partial.scores, [9, 11]);
  assert.equal(partial.groups.length, 11);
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
