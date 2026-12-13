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
import { dispatch } from "../src/operations/dispatch";
import {
  openSession,
  scenarioBinding,
  suiteDigest,
  version,
} from "../src/operations/evaluate";

function command(script: string, args: string[], input = "") {
  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", "scripts/operator" + script + ".ts", ...args],
    {
      input,
      encoding: "utf8",
      timeout: 60000,
      windowsHide: true,
    },
  );
  assert.ifError(result.error);
  return result;
}

test("dispatch stands alone across suite selectors and accepts positionals in either order", () => {
  for (const other of ["--full", "--recovery"])
    assert.throws(() => parseSuite(["--dispatch", other]), /Choose one suite/);
  assert.equal(parseSuite(["--dispatch", "0"]).scenarios, dispatch);
  assert.deepEqual(parseSuite(["repeat", "--dispatch"]).positionals, [
    "repeat",
  ]);
  assert.equal(new Set(cases.map((t) => t.id)).size, cases.length);
});

test("dispatch single-case CLI and interrupted replay bind to the same scenario", () => {
  const task = dispatch[0];
  const input =
    [...task.reference, { tool: "finish", ...task.final }]
      .map((a) => JSON.stringify(a))
      .join("\n") + "\n";
  const run = command("", [task.id], input);
  assert.equal(run.status, 0, run.stderr);
  assert.equal(
    JSON.parse(run.stdout.trim().split("\n").at(-1)!).report.passed,
    true,
  );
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
  const report = inspectCheckpoint({
    ...checkpoint,
    digest: fingerprint(checkpoint),
  });
  assert.equal(report.case, task.id);
  assert.equal(report.steps, task.reference.length - 1);
  assert.ok(report.writes.length > 0);
  assert.ok(!("verdict" in report));
});

test("dispatch scripted control runs through batch and report, rejects cross-suite scoring", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "dispatch-controls-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const connector = join(dir, "reference.mjs");
  const control = Object.fromEntries(
    dispatch.map((s) => [
      s.id,
      [...s.reference, { tool: "finish", ...s.final }],
    ]),
  );
  writeFileSync(
    connector,
    `
    import {createInterface} from "node:readline";
    const controls=${JSON.stringify(control)};
    let actions;
    for await (const line of createInterface({input:process.stdin})) {
      actions ??= controls[JSON.parse(line).id];
      console.log(JSON.stringify(actions.shift()));
    }
  `,
  );
  const args = ["--dispatch", "--connector", connector, "--out", dir];
  assert.notEqual(command("-batch", [...args, "--full"]).status, 0);
  const run = command("-batch", args);
  assert.equal(run.status, 0, run.stderr);
  const { dirs, failures } = JSON.parse(run.stdout);
  assert.deepEqual(failures, []);
  assert.match(
    command("-report", ["--recovery", ...dirs]).stderr,
    /Incorrect case roster/,
  );
  const report = command("-report", ["--dispatch", ...dirs]);
  assert.equal(report.status, 0, report.stderr);
  const score = JSON.parse(report.stdout);
  assert.equal(score.suiteDigest, suiteDigest(dispatch));
  assert.equal(score.passed, dispatch.length);
  assert.equal(score.attempts, dispatch.length);
});
