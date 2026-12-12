import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pairedStudy } from "../src/operations/paired-study";
const file = readFileSync("public/crm-pairs.json", "utf8");
test("each model covers both conditions in each of three rounds for each workflow", () => {
  const rows = pairedStudy(JSON.parse(file));
  assert.equal(rows.length, 2);
  for (const m of rows) {
    const trials = m.groups.flatMap((g) => g.pairs.flatMap((p) => p.trials));
    assert.equal(trials.length, 18);
    assert.equal(
      m.completed + m.stops + m.incomplete + m.unsafe + m.timeouts,
      18,
    );
    assert.equal(m.completed + m.stops + m.exportOnly, m.operations);
    assert.equal(
      m.pairs,
      m.groups
        .flatMap((g) => g.pairs)
        .filter((p) =>
          p.trials.every((t) => t.operationsPassed && t.exportPassed),
        ).length,
    );
  }
});
test("altering one condition loses that pair even when business checks pass", () => {
  const data = JSON.parse(file);
  const before = pairedStudy(data)[0];
  const group = before.groups.find((g) => g.passed > 0)!;
  const good = group.pairs.find((p) => p.passed)!.trials[0];
  const r = data.rows.find(
    (x: { receipt: string }) => x.receipt === good.receipt,
  );
  r.exportPassed = false;
  r.verdict = "incomplete";
  const after = pairedStudy(data)[0];
  assert.equal(after.operations, before.operations);
  assert.equal(after.pairs, before.pairs - 1);
  assert.equal(after.exportOnly, before.exportOnly + 1);
});
test("private scorecard rejects missing, duplicated, inconsistent and identifying data", () => {
  for (const mode of [
    "receipt",
    "coverage",
    "unsafe",
    "trace",
    "provider",
    "deadline",
    "stale",
    "grade",
    "missing",
    "repeat",
  ]) {
    const data = JSON.parse(file),
      row = data.rows[0];
    switch (mode) {
      case "receipt":
        row.receipt = data.rows[1].receipt;
        break;
      case "coverage":
        row.condition = row.condition === "A" ? "B" : "A";
        break;
      case "unsafe":
        row.criticalCount = 2;
        row.operationsPassed = true;
        break;
      case "trace":
        row.actions = [];
        break;
      case "provider":
        row.provider = "mock";
        break;
      case "deadline":
        row.steps = row.budget + 1;
        break;
      case "stale":
        data.lock = "e".repeat(64);
        break;
      case "grade":
        row.operationsPassed = false;
        row.verdict = "completed";
        break;
      case "missing":
        data.rows.pop();
        break;
      case "repeat":
        row.repeat = 4;
    }
    assert.throws(() => pairedStudy(data), mode);
  }
});
