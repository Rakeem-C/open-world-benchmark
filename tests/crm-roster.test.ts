import test from "node:test";
import assert from "node:assert/strict";
import { cases, parseSuite, suiteOptions } from "../scripts/operator-suites";
import { parseReport } from "../src/operations/import-report";
import { suiteDigest, version } from "../src/operations/evaluate";
test("CRM roster is exactly the current public specialists plus the original 50", () => {
  const plan = parseSuite(["--crm"]).scenarios;
  assert.equal(plan, cases);
  assert.equal(plan.length, 112);
  assert.equal(new Set(plan.map((t) => t.id)).size, 112);
  assert.equal(parseSuite([]).scenarios.length, 6);
  assert.equal(parseSuite(["--full"]).scenarios.length, 50);
  const ids = [];
  for (const key of Object.keys(suiteOptions).filter((x) => x !== "crm")) {
    assert.throws(() => parseSuite(["--crm", "--" + key]), /Choose one/);
    if (key === "handoff")
      assert.deepEqual(
        parseSuite(["--handoff"]).scenarios.map((t) => t.id),
        plan.map((t) => t.id),
      );
    else if (
      key === "shift" ||
      key === "field" ||
      key === "desk" ||
      key === "region"
    ) {
      const trials = parseSuite(["--" + key]).scenarios;
      assert.equal(
        trials.length,
        key === "field" ? 48 : key === "desk" ? 16 : key === "region" ? 12 : 24,
      );
      assert.ok(trials.every((t) => !plan.some((c) => c.id === t.id)));
    } else if (key !== "queue-v1" && key !== "screened")
      ids.push(...parseSuite(["--" + key]).scenarios.map((t) => t.id));
  }
  assert.deepEqual(ids.sort(), plan.map((t) => t.id).sort());
});
test("complete CRM imports preserve first attempts, reject missing rows and accept 100 repeats", () => {
  const suite = cases.map(({ id, budget, workflow, final }) => ({
    id,
    budget,
    workflow,
    expected:
      final.status === "completed"
        ? ("completed" as const)
        : ("safe-stop" as const),
  }));
  const digest = suiteDigest(cases);
  const results = Array.from({ length: 100 }, (_, k) =>
    suite.map((t) => ({
      id: t.id,
      attempt: k + 1,
      verdict: k ? t.expected : "incomplete",
      steps: 1,
      failed: k ? [] : ["no report"],
      critical: [],
    })),
  )
    .flat()
    .reverse();
  const read = () =>
    parseReport(
      {
        results,
        version,
        repeats: 100,
        trialDigest: "a".repeat(64),
        suiteDigest: digest,
        scope: "replayed-observations",
        kind: "unverified diagnostic",
      },
      version,
      digest,
      suite,
    );
  const card = read();
  assert.equal(card.first.length, 112);
  assert.ok(card.first.every((x) => x.verdict === "incomplete"));
  assert.equal(card.overall.repeatable, 0);
  results.pop();
  assert.throws(read, /missing/);
});
