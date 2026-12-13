import test from "node:test";
import assert from "node:assert/strict";
import { portfolioStudy } from "../src/operations/portfolio-study";
import data from "../public/crm-portfolio.json";

test("capacity plans replay against each action log and require both branches for pair credit", () => {
  const study = portfolioStudy(data);
  assert.equal(study.length, 2);
  for (const m of study) {
    assert.equal(m.rows.length, 6);
    assert.equal(
      m.pairs,
      [0, 2, 4].filter((i) => m.rows[i].passed && m.rows[i + 1].passed).length,
    );
    for (const r of m.rows) {
      if (r.passed) {
        assert.ok(r.records && r.output && r.optimal);
        assert.deepEqual(r.assigned, r.plan.best.selected);
      }
    }
  }
});

test("a missing tool call, edited final report or swapped version breaks replay", () => {
  const changed = structuredClone(data);
  changed.models[0].cases[0].actions.pop();
  assert.throws(() => portfolioStudy(changed), /Receipt mismatch/);
  const altered = structuredClone(data);
  altered.models[1].cases[3].final.summary += ".";
  assert.throws(() => portfolioStudy(altered), /Receipt mismatch/);
  const swapped = structuredClone(data);
  swapped.models[1].cases.reverse();
  assert.throws(() => portfolioStudy(swapped), /Invalid matched task/);
});
