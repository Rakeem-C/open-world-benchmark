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
