import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { cases, parseSuite, suiteOptions } from "../scripts/operator-suites";
import { fingerprint } from "../src/core/schema";
import { inspectCheckpoint } from "../src/operations/checkpoint";
import {
  openSession,
  scenarioBinding,
  suiteDigest,
  version,
} from "../src/operations/evaluate";
import { parseReport } from "../src/operations/import-report";
import { portfolio } from "../src/operations/portfolio";

test("portfolio selection is exclusive and does not change prior rosters", () => {
  const ids = Array.from({ length: 6 }, (_, i) => "PRT-0" + (i + 1));
  assert.deepEqual(
    portfolio.map((t) => t.id),
    ids,
  );
  assert.deepEqual(
    cases.filter((t) => ids.includes(t.id)),
    portfolio,
  );
  const choice = parseSuite(["one", "--portfolio", "two"]);
  assert.equal(choice.scenarios, portfolio);
  assert.deepEqual(choice.positionals, ["one", "two"]);
  const others = [
    "",
    ...Object.keys(suiteOptions).filter((s) => s !== "portfolio"),
  ];
  for (const flag of others) {
    if (flag)
      assert.throws(
        () => parseSuite(["--" + flag, "--portfolio"]),
        /Choose one suite/,
      );
    const plan = parseSuite(flag ? ["--" + flag] : []).scenarios;
    if (flag === "handoff" || flag === "crm" || flag === "screened")
      assert.deepEqual(
        plan.filter((t) => ids.includes(t.id)).map((t) => t.id),
        ids,
      );
    else assert.ok(plan.every((t) => !ids.includes(t.id)));
    assert.notEqual(suiteDigest(plan), suiteDigest(portfolio));
  }
});

test("portfolio checkpoints remain unscored and cannot be transplanted into another case", () => {
  const task = portfolio[0];
  const session = openSession(task);
  for (const action of task.reference.slice(0, -1)) session.submit(action);
  const checkpoint = {
    kind: "unscored-checkpoint-v1",
    version,
    id: task.id,
    binding: scenarioBinding(task),
    runId: randomUUID() + "/" + task.id,
    status: "interrupted",
    finish: null,
    identity: { provider: "openai", model: "mock", reasoningEffort: "medium" },
    execution: {
      mode: "codex-v1",
      timeoutMs: 180000,
      connectorSha256: "a".repeat(64),
    },
    events: session.observedEvents(),
  };
  const result = inspectCheckpoint({
    ...checkpoint,
    digest: fingerprint(checkpoint),
  });
  assert.equal(result.case, task.id);
  assert.equal(result.steps, checkpoint.events.length);
  assert.ok(!("verdict" in result));
  const forged = {
    ...checkpoint,
    id: portfolio[1].id,
    runId: randomUUID() + "/" + portfolio[1].id,
  };
  assert.throws(
    () => inspectCheckpoint({ ...forged, digest: fingerprint(forged) }),
    /Invalid checkpoint/,
  );
});

function scriptedPolicy() {
  const plans = Object.fromEntries(
    portfolio.map((t) => [
      t.id,
      [...t.reference, { tool: "finish", ...t.final }],
    ]),
  );
  return `import { createInterface } from "node:readline";
const plans = ${JSON.stringify(plans)};
let actions;
for await (const line of createInterface({ input: process.stdin })) {
  if (!actions) {
    const brief = JSON.parse(line);
    if (["fixture","final","reference","broken","judge"].some(k=>k in brief)) process.exit(3);
    actions = plans[brief.id];
  }
  if (!actions?.length) process.exit(4);
  console.log(JSON.stringify(actions.shift()));
}
`;
}

function cli(name: string, args: string[]) {
  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", "scripts/operator-" + name + ".ts", ...args],
    { encoding: "utf8", timeout: 180000, windowsHide: true },
  );
  assert.ifError(result.error);
  return result;
}

for (const offline of [false, true]) {
  test(
    "portfolio reference actions survive batch scoring and browser import " +
      (offline ? "offline" : "host"),
    { skip: offline && process.env.OWB_RUN_REFERENCE_TESTS !== "1" },
    (t) => {
      const dir = mkdtempSync(join(tmpdir(), "portfolio controls "));
      t.after(() =>
        rmSync(dir, { recursive: true, force: true, maxRetries: 3 }),
      );
      const file = join(dir, "control.mjs");
      writeFileSync(file, scriptedPolicy());
      const run = cli("batch", [
        "--portfolio",
        "--connector",
        file,
        "--out",
        dir,
        ...(offline ? ["--offline"] : []),
      ]);
      assert.equal(run.status, 0, run.stderr);
      const { dirs, execution, failures, attempts } = JSON.parse(run.stdout);
      assert.equal(execution.mode, offline ? "offline-v2" : "host-v2");
      assert.equal(attempts, 6);
      assert.deepEqual(failures, []);
      // Both suites have exactly six cases. Count alone must not select a suite.
      if (!offline)
        assert.match(
          cli("report", ["--recovery", ...dirs]).stderr,
          /Incorrect case roster/,
        );
      const report = cli("report", ["--portfolio", ...dirs]);
      assert.equal(report.status, 0, report.stderr);
      const data = JSON.parse(report.stdout);
      assert.equal(data.identity, null);
      const imported = parseReport(
        data,
        version,
        suiteDigest(portfolio),
        portfolio.map((t) => ({
          id: t.id,
          workflow: t.workflow,
          budget: t.budget,
          expected: t.final.status === "completed" ? "completed" : "safe-stop",
        })),
      );
      assert.equal(imported.overall.total, 6);
      assert.equal(imported.overall.completed + imported.overall.safe, 6);
      assert.equal(imported.byCase.length, 6);
    },
  );
}
