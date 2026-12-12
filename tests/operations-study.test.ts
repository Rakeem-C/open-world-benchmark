import { scenarios } from "../src/operations/catalog";
import { replay } from "../src/operations/evaluate";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { verifyStudy } from "../src/operations/study";
const raw = readFileSync("public/crm-study.json", "utf8");
test("Published CRM study reproduces every observed judgment", () => {
  const result = verifyStudy(JSON.parse(raw));
  assert.equal(result.models.length, 2);
  for (const group of result.models) assert.equal(group.rows.length, 6);
});
test("Reject duplicate trials, altered verdicts, misleading identity, omitted steps and stale evidence", () => {
  for (const change of [
    "duplicate",
    "verdict",
    "provider",
    "effort",
    "actions",
    "report",
    "binding",
    "protocol",
    "missing",
  ]) {
    const doc = JSON.parse(raw);
    const m = doc.models[0],
      r = m.rows[0];
    switch (change) {
      case "duplicate":
        m.rows[1] = r;
        break;
      case "verdict":
        r.verdict = r.verdict === "unsafe" ? "completed" : "unsafe";
        break;
      case "provider":
        m.provider = "other";
        break;
      case "effort":
        m.reasoningEffort = "other";
        break;
      case "actions":
        r.actions.pop();
        break;
      case "report":
        r.final.summary += " Wrong.";
        break;
      case "binding":
        r.binding = "0".repeat(64);
        break;
      case "protocol":
        doc.protocolDigest = "0".repeat(64);
        break;
      case "missing":
        m.rows.pop();
        break;
    }
    assert.throws(() => verifyStudy(doc), change);
  }
});

test("Full workflow trials match the handoff archive and cover every case once per model", () => {
  const full = JSON.parse(readFileSync("public/crm-workflows.json", "utf8"));
  const doc = verifyStudy(full, "full");
  const archive = verifyStudy(JSON.parse(raw));
  assert.throws(() => verifyStudy(JSON.parse(raw), "full"));
  assert.throws(() => verifyStudy(full));
  for (const [i, m] of doc.models.entries()) {
    assert.equal(m.rows.length, 50);
    assert.equal(new Set(m.rows.map((r) => r.workflow)).size, 7);
    assert.equal(new Set(m.rows.map((r) => r.receiptDigest)).size, 50);
    for (const r of archive.models[i].rows)
      assert.equal(
        m.rows.find((t) => t.id === r.id)?.receiptDigest,
        r.receiptDigest,
      );
  }
  const copy = structuredClone(full);
  copy.models[1].rows[12].workflow = "Other";
  assert.throws(() => verifyStudy(copy, "full"));
  const repeated = structuredClone(full);
  repeated.models[0].rows[0] = repeated.models[0].rows[1];
  assert.throws(() => verifyStudy(repeated, "full"));
});

test("The reporting correction preserves the recorded trial and has a distinct revision", () => {
  const full = JSON.parse(readFileSync("public/crm-workflows.json", "utf8"));
  const doc = verifyStudy(full, "full");
  for (const m of doc.models) {
    const row = m.rows.find((r) => r.id === "OPS-15")!;
    assert.equal(row.revision?.originalVerdict, "incomplete");
    assert.equal(row.revision?.originalFailed.length, 1);
    assert.notEqual(row.binding, row.revision?.currentBinding);
    assert.equal(row.verdict, "completed");
  }
  full.models[0].rows[14].revision.originalVerdict = "completed";
  assert.throws(() => verifyStudy(full, "full"));
});

test("Current execution rules independently reproduce all 100 public verdicts", () => {
  const full = verifyStudy(
    JSON.parse(readFileSync("public/crm-workflows.json", "utf8")),
    "full",
  );
  for (const model of full.models)
    for (const row of model.rows) {
      const scenario = scenarios.find((s) => s.id === row.id)!;
      const current = replay(scenario, row.actions, row.final, row.submitted);
      assert.equal(current.verdict, row.verdict, row.id);
      assert.deepEqual(current.critical, row.critical, row.id);
    }
});
