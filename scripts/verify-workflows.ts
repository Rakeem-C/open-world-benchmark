import { readFileSync } from "node:fs";
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { usagePairs, usageCsv } from "../src/operations/tool-profile";
import { callStudy } from "../src/operations/call-study";
import { field } from "../src/operations/field";
import { desk, region } from "../src/operations/desk";
import { trialConnector } from "../src/operations/trial-evidence";
import { recordedTrialSchema } from "../src/operations/judgment-study";
import {
  dispatchRepeats,
  repeatsCsv,
} from "../src/operations/dispatch-repeats";
import {
  studiesCsv,
  trialArtifacts,
  completionSeries,
} from "../src/operations/workflow-evidence";
import { withinWindow } from "../src/operations/workflow-window";
import { modelDeadline, suiteDigest } from "../src/operations/evaluate";
import { fingerprint } from "../src/core/schema";

const file = (s: string) =>
  readFileSync(
    new URL("../public/crm-" + s, import.meta.url),
    "utf8",
  ).replaceAll("\r\n", "\n");
const read = (name: string) => JSON.parse(file(name + ".json"));
const records = new Set<string>();
try {
  const f = read("field-trials"),
    d = read("desk-trials"),
    g = read("region-trials"),
    clocks = read("run-times");
  const repeat2 = read("dispatch-2"),
    repeat3 = read("dispatch-3"),
    diagnostics = read("shift-diagnostics");
  const runner = readFileSync(
    new URL("./operator-codex.mjs", import.meta.url),
    "utf8",
  ).replaceAll("\r\n", "\n");
  assert.equal(
    createHash("sha256").update(runner).digest("hex"),
    trialConnector,
  );
  for (const [i, plan] of [field, desk, region].entries()) {
    const spec = read(["field", "desk", "region"][i] + "-plan");
    assert.equal(spec.suiteDigest, suiteDigest(plan));
    assert.equal(spec.timeoutMs, modelDeadline(plan));
    assert.equal(spec.connectorSha256, trialConnector);
    assert.ok(plan.every((c) => c.budget === spec.toolBudget));
    assert.deepEqual(
      (spec.order ?? spec.laneOrder.flat()).sort(),
      plan.map((t) => t.id),
    );
  }
  const data = trialArtifacts(f, d, g, clocks);
  const repeats = dispatchRepeats(f, repeat2, repeat3);
  const study = callStudy(diagnostics);
  const usage = usagePairs(f, d, g, repeat2, repeat3);
  assert.equal(usageCsv(usage), file("tool-use.csv"));
  assert.equal(studiesCsv(data), file("workflow-trials.csv"));
  assert.equal(repeatsCsv(repeats), file("dispatch-rounds.csv"));
  const initial = new Set(
    recordedTrialSchema
      .parse(read("shift-trials"))
      .models.flatMap((m) => m.cases.map((c) => c.batch)),
  );
  for (const raw of [
    f,
    d,
    g,
    repeat2,
    repeat3,
    diagnostics.original.trials,
    diagnostics.clarified.trials,
  ]) {
    const archive = recordedTrialSchema.parse(raw);
    for (const m of archive.models)
      for (const c of m.cases) {
        if (initial.has(c.batch) || records.has(c.batch))
          throw Error("Duplicate attempt");
        records.add(c.batch);
      }
  }
  assert.equal(records.size, 296);
  const series = completionSeries(data);
  console.log(
    "Verified",
    records.size,
    "separate recorded sessions and all three CSV downloads.",
  );
  for (const [i, m] of data.workflow.models.entries()) {
    const { provider, model, reasoningEffort } = m.identity;
    console.log({ provider, model, reasoningEffort });
    console.log({
      fieldPasses: m.passed,
      verifiedMessages: m.all.verified,
      recoveryPasses: data.routes.models[i].passed,
      regionalPasses: data.regions.models[i].passed,
      repeatPasses: repeats[i].followUp,
      originalShiftBriefAffected: study[0][i].affected,
      clarifiedShiftBriefAffected: study[1][i].affected,
      medianLocalSeconds: series.map(
        (s) => withinWindow(s, "seconds", 750).rows[i].p50,
      ),
    });
  }
  console.log("Timing record", fingerprint(clocks));
} catch {
  console.error(
    "The published workflow inputs or replays did not verify. Check release files and run the evidence tests.",
  );
  process.exitCode = 1;
}
