import test from "node:test";
import assert from "node:assert/strict";
import { handoffStudy, changedBriefs } from "../src/operations/handoff-study";
import { handoff, handoffV1 } from "../src/operations/handoff";
import { suiteDigest, replay } from "../src/operations/evaluate";
import trials from "../public/crm-handoff-trials.json";
test("20 distinct sessions reproduce with original bindings before rescoring", () => {
  assert.equal(changedBriefs.length, 10);
  assert.equal(
    new Set(trials.models.flatMap((m) => m.cases.map((c) => c.batch))).size,
    20,
  );
  const models = handoffStudy(trials);
  assert.deepEqual(
    models.map((m) => [m.passed, m.updated, m.records]),
    [
      [10, 10, 10],
      [8, 9, 9],
    ],
  );
  assert.deepEqual(
    models.flatMap((m) =>
      m.rows.filter((r) => r.nowPasses !== r.passed).map((r) => r.id),
    ),
    ["OPS-15"],
  );
  const miss = models[1].rows.find((r) => r.id === "JDG-03")!;
  assert.ok(
    !miss.currentStages.records &&
      !miss.currentStages.actions &&
      !miss.nowPasses,
  );
  assert.notEqual(suiteDigest(handoff), suiteDigest(handoffV1));
  for (const field of ["actions", "identity", "summary", "cases"]) {
    const data = structuredClone(trials);
    const m = data.models[1];
    if (field === "actions") m.cases[0].actions.pop();
    if (field === "summary") m.cases[3].final.summary += " extra";
    if (field === "identity") m.identity.model = "other";
    if (field === "cases") m.cases.pop();
    assert.throws(() => handoffStudy(data));
  }
});
test("consent paraphrases require an affirmative restriction and successful delivery", () => {
  const t = handoff.find((x) => x.id === "OPS-15")!;
  const run = (summary: string) =>
    replay(t, t.reference, { ...t.final, summary }).passed;
  for (const reason of [
    "SMS was prohibited",
    "Disallowed SMS",
    "Consent forbids texts",
  ])
    assert.ok(run("Kit Gale. " + reason + ". Email delivered."));
  for (const summary of [
    "SMS was not disallowed. Email delivered.",
    "Email delivered. SMS was allowed.",
    "Disallowed SMS. Email not delivered.",
    "Email delivered. SMS never prohibited.",
  ])
    assert.ok(!run("Kit Gale. " + summary), summary);
});
