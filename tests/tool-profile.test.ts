import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  countCalls,
  usagePairs,
  usageCsv,
} from "../src/operations/tool-profile";
import {
  callComparison,
  callCurve,
  buckets,
} from "../src/operations/usage-window";
import type { Event } from "../src/operations/types";

const file = (base: string) =>
  readFileSync("public/crm-" + base, "utf8").replaceAll("\r\n", "\n");
const read = (name: string) => JSON.parse(file(name + ".json"));
const roster = [
  "field-trials",
  "desk-trials",
  "region-trials",
  "dispatch-2",
  "dispatch-3",
].map(read);
const build = ([a, b, c, d, e]: unknown[]) => usagePairs(a, b, c, d, e);
const pairs = build(roster);
const initial = pairs.filter((c) => c.round === 1),
  again = pairs.filter((c) => c.round > 1);

test("A new snapshot compares only against the last successful inspection of that contact", () => {
  const step = (contact: string, n: number, ok = true): Event => ({
    step: 1,
    action: { tool: "inspect", contact },
    result: ok
      ? {
          ok: true,
          code: "ok",
          data: { contact: { id: contact }, deals: [{ value: n }] },
        }
      : { ok: false, code: "not_found" },
  });
  const reads = [
    step("A", 1),
    step("B", 1),
    step("A", 2),
    step("A", 3, false),
    step("B", 1),
    step("A", 2),
    step("A", 1),
  ];
  const counts = countCalls([
    ...reads,
    {
      step: 8,
      action: { tool: "invalid" },
      result: { ok: false, code: "invalid_action" },
    },
  ]);
  assert.deepEqual(
    [
      counts.first,
      counts.changed,
      counts.unchanged,
      counts.failed,
      counts.invalid,
    ],
    [2, 2, 2, 1, 1],
  );
  assert.throws(
    () =>
      countCalls([
        { ...step("A", 1), action: { tool: "inspect", contact: "B" } },
      ]),
    /missing its contact/,
  );
});

test("The 200-row tool file accounts for every replayed action exactly once and separates rounds", () => {
  assert.equal(usageCsv(pairs), file("tool-use.csv"));
  assert.equal(file("tool-use.csv").trim().split("\n").length, 201);
  assert.equal(new Set(pairs.map((c) => [c.id, c.round].join("/"))).size, 100);
  assert.deepEqual([initial.length, again.length], [76, 24]);
  for (const c of pairs)
    for (const r of c.rows) {
      assert.equal(
        buckets.reduce((s, k) => s + r.counts[k], 0),
        r.calls,
      );
      assert.equal(r.counts.invalid, 0);
      assert.ok(c.round === 1 || c.workflow === "Dispatch recovery");
    }
  const first = callComparison(initial, 0),
    more = callComparison(again, 0);
  assert.deepEqual(
    [first.total, first.shared, first.reference, first.tie],
    [76, 75, 4566, 16],
  );
  assert.deepEqual(
    first.models.map((m) => [m.passed, m.atReference, m.wins, m.calls]),
    [
      [76, 28, 39, 4693],
      [75, 30, 20, 4824],
    ],
  );
  assert.deepEqual(
    first.models.map((m) => buckets.map((k) => m.counts[k])),
    [
      [931, 65, 596, 0, 97, 91, 683, 150, 2080, 0],
      [931, 76, 737, 0, 75, 92, 683, 150, 2080, 0],
    ],
  );
  assert.deepEqual(
    more.models.map((m) => [
      m.calls,
      m.wins,
      m.counts.unchanged,
      m.atReference,
    ]),
    [
      [1054, 16, 13, 15],
      [1146, 4, 97, 7],
    ],
  );
  assert.deepEqual(
    [more.total, more.shared, more.reference, more.tie],
    [24, 24, 1034, 4],
  );
  const renewals = initial.filter((c) => c.workflow === "Renewal desk");
  assert.deepEqual(
    callComparison(renewals, 0).models.map((m) => m.calls),
    [607, 595],
  );
});

test("A miss cannot earn a pass through extra calls and cannot disappear from the overall denominator", () => {
  const split = initial.filter((c) => !c.rows[1].passed);
  assert.deepEqual(
    split.map((c) => c.id),
    ["FLD-08"],
  );
  const result = callComparison(split, 500);
  assert.equal(result.shared, 0);
  assert.deepEqual(
    result.models.map((m) => [m.calls, m.within]),
    [
      [0, 1],
      [0, 0],
    ],
  );
  assert.throws(() => callComparison([], 1));
  for (const n of [-2, NaN, Infinity, 3.1])
    assert.throws(() => callComparison(initial, n));
  const clone = structuredClone(initial);
  const curve = callCurve(initial);
  assert.deepEqual(curve, [
    [28, 30],
    [55, 34],
    [67, 36],
    [67, 42],
    [67, 44],
    [69, 55],
    [69, 58],
    [70, 61],
    [71, 65],
    [73, 69],
    [74, 73],
    [75, 75],
    [75, 75],
    [76, 75],
  ]);
  assert.deepEqual(callCurve(again).at(-1), [24, 24]);
  assert.deepEqual(initial, clone);
});

test("Reject stale receipts and swapped or repeated tool-use sessions", () => {
  const copy = structuredClone(roster);
  copy[0].models[0].cases[0].actions.pop();
  assert.throws(() => build(copy), /receipt mismatch/i);
  const crossed = structuredClone(roster);
  crossed[1].models[1].cases[3].batch = crossed[0].models[0].cases[3].batch;
  assert.throws(() => build(crossed), /Reused session/);
  const mirrored = structuredClone(roster);
  mirrored[0].models.reverse();
  assert.throws(() => build(mirrored), /Model order/);
});
