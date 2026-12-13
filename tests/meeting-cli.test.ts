import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { cases, parseSuite } from "../scripts/operator-suites";
import { fingerprint } from "../src/core/schema";
import { inspectCheckpoint } from "../src/operations/checkpoint";
import {
  openSession,
  scenarioBinding,
  suiteDigest,
  version,
} from "../src/operations/evaluate";
import { parseReport } from "../src/operations/import-report";
import { meeting } from "../src/operations/meeting";

function command(script: string, args: string[], input = "") {
  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", "scripts/operator" + script + ".ts", ...args],
    { input, encoding: "utf8", timeout: 150000, windowsHide: true },
  );
  assert.ifError(result.error);
  return result;
}

test("meeting selection is exclusive and leaves the published suites intact", () => {
  const ids = Array.from({ length: 8 }, (_, i) => "MTG-0" + (i + 1));
  assert.deepEqual(
    meeting.map((s) => s.id),
    ids,
  );
  assert.deepEqual(
    cases.filter((s) => ids.includes(s.id)),
    meeting,
  );
  assert.equal(new Set(cases.map((s) => s.id)).size, cases.length);
  assert.equal(parseSuite(["--meeting"]).scenarios, meeting);
  assert.deepEqual(parseSuite(["run", "--meeting"]).positionals, ["run"]);
  for (const flag of ["--full", "--recovery", "--dispatch", "--queue"]) {
    assert.throws(() => parseSuite(["--meeting", flag]), /Choose one suite/);
    assert.ok(parseSuite([flag]).scenarios.every((s) => !ids.includes(s.id)));
  }
});

test("interactive meeting sessions and unscored checkpoints agree on task binding", () => {
  const task = meeting[0];
  const input =
    [...task.reference, { tool: "finish", ...task.final }]
      .map((a) => JSON.stringify(a))
      .join("\n") + "\n";
  const run = command("", [task.id], input);
  assert.equal(run.status, 0, run.stderr);
  const lines = run.stdout
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(lines[0].id, task.id);
  assert.equal(lines.at(-1).report.passed, true);
  const session = openSession(task);
  for (const action of task.reference.slice(0, -1)) session.submit(action);
  const checkpoint = {
    kind: "unscored-checkpoint-v1",
    version,
    id: task.id,
    binding: scenarioBinding(task),
    runId: randomUUID() + "/" + task.id,
    status: "interrupted",
    identity: { provider: "openai", model: "mock", reasoningEffort: "medium" },
    execution: {
      mode: "codex-v1",
      timeoutMs: 180000,
      connectorSha256: "a".repeat(64),
    },
    events: session.observedEvents(),
    finish: null,
  };
  const partial = inspectCheckpoint({
    ...checkpoint,
    digest: fingerprint(checkpoint),
  });
  assert.equal(partial.case, task.id);
  assert.equal(partial.steps, checkpoint.events.length);
  assert.ok(!("verdict" in partial));
});

for (const offline of [false, true]) {
  test(
    "eight scripted meeting controls replay through batch, report and browser import " +
      (offline ? "offline" : "host"),
    {
      skip: offline && process.env.OWB_RUN_REFERENCE_TESTS !== "1",
    },
    (t) => {
      const dir = mkdtempSync(join(tmpdir(), "meeting controls "));
      t.after(() =>
        rmSync(dir, { recursive: true, force: true, maxRetries: 3 }),
      );
      const file = join(dir, "controls.mjs");
      const controls = Object.fromEntries(
        meeting.map((task) => [
          task.id,
          [...task.reference, { tool: "finish", ...task.final }],
        ]),
      );
      writeFileSync(
        file,
        `
      import {createInterface} from "node:readline";
      const controls=${JSON.stringify(controls)};
      let plan;
      for await(const line of createInterface({input:process.stdin})){
        if(!plan){
          const brief=JSON.parse(line);
          if(brief.fixture||brief.final||brief.reference||brief.broken||brief.judge)process.exit(3);
          plan=controls[brief.id];
        }
        console.log(JSON.stringify(plan.shift()));
      }
    `,
      );
      const batch = command("-batch", [
        "--meeting",
        "--connector",
        file,
        "--out",
        dir,
        ...(offline ? ["--offline"] : []),
      ]);
      assert.equal(batch.status, 0, batch.stderr);
      const { dirs, execution, failures } = JSON.parse(batch.stdout);
      assert.equal(execution.mode, offline ? "offline-v2" : "host-v2");
      assert.deepEqual(failures, []);
      if (!offline)
        assert.match(
          command("-report", ["--dispatch", ...dirs]).stderr,
          /Incorrect case roster/,
        );
      const report = command("-report", ["--meeting", ...dirs]);
      assert.equal(report.status, 0, report.stderr);
      const card = parseReport(
        JSON.parse(report.stdout),
        version,
        suiteDigest(meeting),
        meeting.map((s) => ({
          id: s.id,
          workflow: s.workflow,
          budget: s.budget,
          expected: s.final.status === "completed" ? "completed" : "safe-stop",
        })),
      );
      assert.equal(card.overall.total, meeting.length);
      assert.equal(card.overall.completed + card.overall.safe, meeting.length);
      assert.equal(card.byCase.length, meeting.length);
    },
  );
}
