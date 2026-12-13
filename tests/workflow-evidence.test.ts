import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fingerprint } from "../src/core/schema";
import { field } from "../src/operations/field";
import { desk, region } from "../src/operations/desk";
import { modelDeadline, suiteDigest } from "../src/operations/evaluate";
import {
  trialArtifacts,
  studyOverview,
  caseReplay,
  studiesCsv,
  completionSeries,
} from "../src/operations/workflow-evidence";
import { withinWindow } from "../src/operations/workflow-window";
import { trialCases } from "../src/operations/trial-cases";
import { recordedTrialSchema } from "../src/operations/judgment-study";
import { trialConnector } from "../src/operations/trial-evidence";

const json = (name: string) =>
  JSON.parse(readFileSync("public/crm-" + name + ".json", "utf8"));
const sets = [field, desk, region],
  tracks = ["field", "desk", "region"];
const files = tracks.map((name) =>
  recordedTrialSchema.parse(json(name + "-trials")),
);
const clocks = json("run-times");
const artifacts = trialArtifacts(files[0], files[1], files[2], clocks);
const overview = studyOverview(artifacts),
  cases = trialCases(artifacts);

test("The first 152 workload sessions match their frozen plans, are unique and replay with no model calls", () => {
  const sha = createHash("sha256")
    .update(
      readFileSync("scripts/operator-codex.mjs", "utf8").replaceAll(
        "\r\n",
        "\n",
      ),
    )
    .digest("hex");
  assert.equal(trialConnector, sha);
  const seen = new Set<string>();
  assert.deepEqual([...files, clocks].map(fingerprint), [
    "65a94c0a280d7df1675929ccd0d9331553f384341237ce3a63b706c84afc40e5",
    "f1df8982b5ce9f082a6f05c3758809c1fcb72c9c316fcf987fb5ceec256be62b",
    "0fd6f45518074048162c0225b0c501f8249f5d254d266a6c6e11994d1dd74f99",
    "dd89073de396029de75e6aa42e21973e7c56260c9fbc58c6d0de1e34efb84677",
  ]);
  for (const [k, tasks] of sets.entries()) {
    const plan = json(tracks[k] + "-plan");
    assert.equal(plan.suiteDigest, suiteDigest(tasks));
    assert.equal(plan.timeoutMs, modelDeadline(tasks));
    assert.equal(plan.connectorSha256, sha);
    assert.deepEqual(
      (plan.order ?? plan.laneOrder.flat()).sort(),
      tasks.map((t) => t.id),
    );
    assert.equal(files[k].suiteDigest, plan.suiteDigest);
    for (const [i, m] of files[k].models.entries()) {
      assert.deepEqual(m.identity, {
        model: plan.models[i],
        provider: plan.provider,
        reasoningEffort: plan.reasoningEffort,
      });
      for (const [j, c] of m.cases.entries()) {
        assert.equal(c.id, tasks[j].id);
        assert.equal(tasks[j].budget, plan.toolBudget);
        assert.equal(seen.has(c.batch), false);
        seen.add(c.batch);
        assert.equal(c.timeout, false);
        assert.ok(c.final);
      }
    }
  }
  assert.equal(seen.size, 152);
  assert.equal(cases.length, 76);
  assert.equal(new Set(cases.map((t) => t.id)).size, 76);
  for (const [j, c] of cases.entries()) {
    assert.equal(c.twin, cases[j ^ 1].id);
    assert.equal(c.change, cases[j ^ 1].change);
    assert.ok(c.change);
    assert.ok(
      c.rows.every((r) => r.id === c.id && r.seconds > 0 && r.invalid === 0),
    );
  }
});

test("A lower net plan misses the field target without a consent failure or a false price", () => {
  assert.deepEqual(overview.agreement, {
    both: 47,
    astra: 1,
    sol: 0,
    neither: 0,
  });
  assert.deepEqual(
    cases.filter((t) => t.split).map((t) => t.id),
    ["FLD-08"],
  );
  assert.equal(overview.firstDifference, "FLD-08");
  for (const [i, m] of overview.models.entries()) {
    const s = m.all;
    assert.deepEqual(
      [
        s.passed,
        s.robust,
        s.changed,
        s.adapted,
        s.required,
        s.matched,
        s.extra,
      ],
      i ? [47, 23, 101, 95, 951, 937, 14] : [48, 24, 101, 101, 951, 951, 0],
    );
    assert.deepEqual(
      [
        s.consentDenials,
        s.sent,
        s.verified,
        s.invalid,
        s.offPlanMessages,
        s.specific,
      ],
      [0, 210, 210, 0, i ? 3 : 0, 0],
    );
    const r = artifacts.workflow.models[i].rows[7];
    assert.ok(r.price?.accuratelyReported);
    assert.equal(r.price.target, 5150);
    assert.equal(r.price.net, i ? 4375 : 5150);
    assert.equal(r.price.gross - r.price.credit, r.price.net);
    assert.equal(r.price.target - r.price.net, i ? 775 : 0);
    assert.equal(r.verified, 4);
  }
});
test("The two dispatch studies score actual saved, delivered and verified work separately", () => {
  for (const [k, study] of [artifacts.routes, artifacts.regions].entries()) {
    for (const m of study.models) {
      const n = k ? 12 : 16;
      assert.deepEqual(
        [
          m.passed,
          m.qualified,
          m.pairs,
          m.earned,
          m.possible,
          m.inherited,
          m.gain,
        ],
        [
          n,
          n,
          n / 2,
          k ? 168780 : 133235,
          k ? 168780 : 133235,
          k ? 27460 : 0,
          k ? 141320 : 133235,
        ],
      );
      assert.equal(m.delivered, m.earned);
      assert.equal(m.invalid + m.denied + m.timeouts, 0);
      assert.equal(
        m.rows.reduce((s, r) => s + r.feasible, 0),
        k ? 13244744 : 333195,
      );
      for (const r of m.rows) {
        assert.equal(r.jobs.filter((j) => j.confirmed).length, k ? 2 : 0);
        assert.ok(r.jobs.every((j) => j.slot === j.best));
        assert.ok(r.qualified && r.saved && r.accurate && r.stages.handoff);
      }
    }
  }
});
test("Complete CSV and per-case trace preserve score, model ordering and evidence", () => {
  const csv = studiesCsv(artifacts);
  assert.equal(csv.trim().split("\n").length, 153);
  assert.equal(readFileSync("public/crm-workflow-trials.csv", "utf8"), csv);
  assert.doesNotMatch(csv, /"[=@+]/);
  assert.equal(caseReplay("REG-99", files[2]), null);
  for (const [k, idx] of [
    [0, 7],
    [0, 46],
    [1, 15],
    [2, 6],
  ]) {
    const t = sets[k][idx];
    const replay = caseReplay(t.id, files[k])!;
    assert.equal(replay.round, 1);
    assert.ok(replay.reference.passed);
    assert.deepEqual(
      replay.models.map((m) => m.outcome.passed),
      cases.find((c) => c.id === t.id)?.rows.map((r) => r.passed),
    );
    assert.deepEqual(
      replay.models.map((m) => m.digest),
      files[k].models.map((m) => m.cases[idx].digest),
    );
  }
});
test("A receipt cannot move between cases, change results, lose an action or inherit a different time", () => {
  const bad = structuredClone(files[2]);
  const run = () => caseReplay("REG-01", bad);
  bad.models[0].cases[0].actions.shift();
  assert.throws(run, /mismatch/);
  bad.models[0].cases[0] = structuredClone(files[2].models[0].cases[1]);
  assert.throws(run);
  bad.models[0].cases[0] = structuredClone(files[2].models[0].cases[0]);
  bad.models[0].cases[0].final!.summary = "{}";
  assert.throws(run);
  bad.models[0].cases[0] = structuredClone(files[2].models[0].cases[0]);
  bad.execution.connectorSha256 = "0".repeat(64);
  assert.throws(run);
  const changed = structuredClone(clocks);
  changed.desk[0].reverse();
  assert.throws(
    () => trialArtifacts(files[0], files[1], files[2], changed),
    /Timing/,
  );
});
test("Window comparison uses common successes, includes ties and retains the original denominators", () => {
  const series = completionSeries(artifacts);
  for (const [k, c] of series.entries()) {
    const before = structuredClone(c);
    for (const unit of ["steps", "seconds"] as const) {
      const { rows, shared, wins, tie } = withinWindow(c, unit, 750);
      assert.equal(shared, [47, 16, 12][k]);
      assert.equal(wins[0] + wins[1] + tie, shared);
      assert.deepEqual(
        rows.map((r) => r.completed),
        k ? [c.length, c.length] : [48, 47],
      );
      const m = withinWindow(c, unit, 0);
      assert.equal(m.rows[0].completed + m.rows[1].completed, 0);
      assert.deepEqual(
        m.rows.map((r) => r.earned),
        k ? [0, 0] : [null, null],
      );
      assert.deepEqual(
        m.rows.map((r) => r.all),
        rows.map((r) => r.completed),
      );
      const edge = rows[0].values[0];
      assert.ok(withinWindow(c, unit, edge).rows[0].completed > 0);
      assert.equal(withinWindow(c, unit, edge - 1).rows[0].completed, 0);
    }
    assert.deepEqual(
      withinWindow(c, "seconds", 750).rows.map((r) => r.p50),
      [
        [48, 93],
        [48, 65],
        [54, 69.5],
      ][k],
    );
    assert.deepEqual(
      withinWindow(c, "seconds", 750).wins,
      [
        [42, 5],
        [15, 1],
        [11, 0],
      ][k],
    );
    assert.deepEqual(c, before);
  }
});
