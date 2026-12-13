import { test } from "node:test";
import assert from "node:assert/strict";
import { matrix } from "../src/components/crm-matrix";
import {
  callProfile,
  caseExport,
  publicCases,
  selectCases,
} from "../src/components/public-cases";
const all = publicCases(matrix);
test("each of 100 cases is counted once and all 16 extra runs remain traceable", () => {
  assert.equal(all.length, 100);
  assert.equal(all.flatMap((c) => c.history).length, 116);
  assert.equal(all.filter((c) => c.history.length === 2).length, 4);
  assert.equal(all.filter((c) => c.history.length === 3).length, 6);
  assert.equal(all.filter((c) => c.source === "crm-pairs").length, 0);
  const s = selectCases(all, 0, "");
  assert.equal(s.both, 96);
  assert.equal(s.neither, 0);
  assert.deepEqual(s.only, [0, 4]);
  const csv = caseExport(all, "https://example.org");
  assert.equal(csv.length, 101);
  assert.equal(csv.slice(1).filter((row) => row.at(-1)).length, 5);
  assert.equal(new Set(csv.slice(1).map((r) => r[0])).size, 100);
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
    ["Send messages", 45],
    ["Check delivery", 53],
    ["Manage tasks", 80],
    ["Update deals", 42],
    ["Change bookings", 46],
    ["Escalate", 38],
  ] as const) {
    const s = selectCases(all, 0, label);
    assert.equal(s.cases.length, total);
    assert.equal(s.both + s.neither + s.only[0] + s.only[1], total);
  }
  assert.equal(selectCases(all, 4, "").cases.length, 55);
  assert.equal(selectCases(all, 8, "").cases.length, 23);
  assert.equal(selectCases(all, 8, "Send messages").cases.length, 18);
  assert.equal(selectCases(all, 8, "Update deals").both, 15);
  assert.equal(
    selectCases(all, 0, "Update deals").cases.find((c) => c.id === "JDG-04")!
      .verdicts[0],
    "timeout",
  );
});

test("tool counts compare joint successes and preserve failures in capped rates", () => {
  assert.deepEqual(callProfile(all, 20), {
    matched: 96,
    tied: 83,
    models: [
      { within: 78, over: 18, total: 1109, fewer: 8 },
      { within: 80, over: 20, total: 1123, fewer: 5 },
    ],
  });
  const timeout = all.find((c) => c.id === "JDG-04")!;
  assert.deepEqual(
    callProfile([timeout], 6).models.map((m) => m.within),
    [0, 1],
  );
  assert.equal(callProfile([timeout], 6).matched, 0);
  assert.deepEqual(
    callProfile(all, 36).models.map((m) => m.within),
    [96, 100],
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
