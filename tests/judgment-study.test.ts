import test from "node:test";
import assert from "node:assert/strict";
import { judgmentStudy } from "../src/operations/judgment-study";
import data from "../public/crm-judgment.json";
test("judgment trials replay in pairs and reject changed actions or answers", () => {
  for (const model of judgmentStudy(data)) {
    assert.equal(model.rows.length, 6);
    for (const r of model.rows)
      if (r.passed) assert.equal(r.alternate.matched, false);
    assert.equal(
      model.pairs,
      [0, 2, 4].filter((i) => model.rows[i].passed && model.rows[i + 1].passed)
        .length,
    );
  }
  for (const change of ["actions", "answer", "binding"]) {
    const sample = structuredClone(data);
    const first = sample.models[0].cases[0];
    if (change === "actions") first.actions.pop();
    else if (change === "answer") first.final!.summary += "!";
    else first.binding = "0".repeat(64);
    assert.throws(() => judgmentStudy(sample));
  }
});

test("saved changes cannot substitute for a missing final report", () => {
  const row = judgmentStudy(data)[0].rows[3];
  assert.equal(row.verdict, "timeout");
  assert.equal(row.records, true);
  assert.equal(row.passed, false);
  const fake = structuredClone(data);
  fake.models[0].cases[3].timeout = false;
  assert.throws(() => judgmentStudy(fake));
});
