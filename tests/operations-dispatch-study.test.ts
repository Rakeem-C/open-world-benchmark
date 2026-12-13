import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { dispatchStudy } from "../src/operations/dispatch-study";
const load = () => JSON.parse(readFileSync("public/crm-dispatch.json", "utf8"));

test("dispatch trial receipts bind every action, report, identity, case, timing and cohort", () => {
  const models = dispatchStudy(load());
  for (const m of models) {
    assert.equal(m.rows.length, 8);
    assert.equal(m.passed, m.rows.filter((r) => r.passed).length);
    assert.equal(
      m.pairs,
      [0, 2, 4, 6].filter((i) => m.rows[i].passed && m.rows[i + 1].passed)
        .length,
    );
    for (const r of m.rows) {
      assert.equal(typeof r.currentReview, "boolean");
      assert.equal(typeof r.records, "boolean");
      assert.equal(typeof r.delivery, "boolean");
      assert.equal(typeof r.exported, "boolean");
      if (r.passed)
        assert.ok(r.records && r.delivery && r.exported && r.firstReview === 3);
    }
  }
  for (const field of [
    "action",
    "report",
    "identity",
    "id",
    "budget",
    "duplicate",
    "batch",
    "digest",
    "ordering",
    "cohort",
  ]) {
    const data = load(),
      m = data.models[0],
      r = m.cases[0];
    switch (field) {
      case "action":
        r.actions.shift();
        break;
      case "report":
        r.final.summary += ".";
        break;
      case "identity":
        m.identity.reasoningEffort = "high";
        break;
      case "id":
        r.id = "DSP-09";
        break;
      case "budget":
        data.execution.timeoutMs++;
        break;
      case "duplicate":
        m.cases[1] = r;
        break;
      case "batch":
        data.models[1].batch = m.batch;
        break;
      case "digest":
        r.digest = "a".repeat(64);
        break;
      case "ordering":
        m.cases.reverse();
        break;
      case "cohort":
        m.cases.pop();
        break;
    }
    assert.throws(() => dispatchStudy(data), field);
  }
});
