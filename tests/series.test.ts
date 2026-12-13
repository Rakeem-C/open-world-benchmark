import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fingerprint } from "../src/core/schema";
import { series, initialize } from "../src/operations/series";
import { scenarios } from "../src/operations/scenarios";
import {
  scenarioBinding,
  replay,
  version,
  suiteDigest,
} from "../src/operations/evaluate";
import { parseReport } from "../src/operations/import-report";
import type { Scenario } from "../src/operations/types";

const identity = {
  provider: "openai",
  model: "mock",
  reasoningEffort: "medium",
};
const connectorSha256 = createHash("sha256")
  .update(
    readFileSync("scripts/operator-codex.mjs", "utf8").replaceAll("\r\n", "\n"),
  )
  .digest("hex");
const opts = { plan: scenarios, identity, connectorSha256 };
function temp(t: { after(fn: () => void): void }) {
  const path = mkdtempSync(join(tmpdir(), "crm-series-"));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  return path;
}
function sample(t: Scenario, batch: string, mode = "complete") {
  const common = {
    version,
    id: t.id,
    runId: batch + "/" + t.id,
    binding: scenarioBinding(t),
    identity,
    execution: { mode: "codex-v1", timeoutMs: 180000, connectorSha256 },
  };
  const report = replay(t, t.reference, t.final);
  const record =
    mode === "complete"
      ? { ...common, kind: "local-unverified-pilot", submitted: true, report }
      : {
          ...common,
          kind: "unscored-checkpoint-v1",
          status: mode === "finished" ? "timeout" : mode,
          events:
            mode === "unsafe"
              ? replay(t, t.broken, t.final).events
              : report.events,
          finish: mode === "finished" ? t.final : null,
        };
  if (mode === "unsafe" && "status" in record) record.status = "timeout";
  return JSON.stringify({ ...record, digest: fingerprint(record) });
}
function worker(mode: string, seen: string[]) {
  return (t: Scenario, cwd: string) => {
    seen.push(t.id);
    const id = randomUUID(),
      path = join(cwd, "artifacts", "operator", id);
    mkdirSync(path, { recursive: true });
    writeFileSync(
      join(path, t.id + (mode === "complete" ? ".json" : ".partial")),
      sample(t, id, mode),
    );
    return mode === "complete" ? 0 : 1;
  };
}
test("resume preserves first attempts and reports a terminal timeout even when all writes were saved", (t) => {
  const path = join(temp(t), "run"),
    seen: string[] = [];
  initialize(path, opts);
  const partial = series(path, opts, 1, worker("timeout", seen));
  assert.deepEqual(partial, {
    complete: false,
    finished: 1,
    remaining: 5,
    next: "OPS-02",
    deadlines: ["OPS-01"],
  });
  const changed = { ...opts, identity: { ...identity, model: "different" } };
  assert.throws(() => series(path, changed, 5, worker("complete", seen)));
  assert.throws(() =>
    series(
      path,
      { ...opts, plan: scenarios.slice(1) },
      5,
      worker("complete", seen),
    ),
  );
  assert.throws(() =>
    series(
      path,
      { ...opts, connectorSha256: "b".repeat(64) },
      5,
      worker("complete", seen),
    ),
  );
  const result = series(path, opts, 6, worker("complete", seen));
  assert.ok(result.complete);
  assert.equal(result.score.passed, 5);
  assert.deepEqual(result.score.deadlines, ["OPS-01"]);
  assert.equal(result.score.results[0].verdict, "incomplete");
  assert.equal(result.score.results[0].stages.handoff, null);
  assert.ok(result.score.results[0].failed.some((r) => r.includes("deadline")));
  assert.deepEqual(series(path, opts, 6, worker("complete", seen)), result);
  assert.deepEqual(
    seen,
    scenarios.map((s) => s.id),
  );
  const card = parseReport(
    result.score,
    version,
    suiteDigest(scenarios),
    scenarios.map((t) => ({
      id: t.id,
      workflow: t.workflow,
      budget: t.budget,
      expected: t.final.status === "completed" ? "completed" : "safe-stop",
    })),
  );
  assert.equal(card.overall.incomplete, 1);
  assert.equal(card.overall.deadlines, 1);
  const run = spawnSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "scripts/operator-series.ts",
      "--directory",
      path,
      "--report-only",
      "--model",
      "mock",
      "--effort",
      "medium",
    ],
    { encoding: "utf8", windowsHide: true },
  );
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(JSON.parse(run.stdout), result.score);
});
test("open, conflicting, empty, interrupted or unconfirmed slots cannot be silently scored or retried", (t) => {
  for (const mode of ["open", "interrupted", "finished", "empty", "conflict"]) {
    const path = join(temp(t), "run"),
      seen: string[] = [];
    initialize(path, opts);
    assert.throws(() =>
      series(path, opts, 1, (task, cwd) => {
        if (mode === "empty") return 1;
        if (mode === "conflict") worker("complete", seen)(task, cwd);
        return worker(mode, seen)(task, cwd);
      }),
    );
    assert.throws(() => series(path, opts, 6, () => assert.fail("retried")));
  }
});
test("an imported native prefix must replay exactly, must have no gaps and leaves original evidence intact", (t) => {
  const base = temp(t),
    batch = randomUUID(),
    source = join(base, batch),
    dir = join(base, "run");
  mkdirSync(source);
  const a = join(source, "OPS-01.json"),
    b = join(source, "OPS-02.partial");
  const original = sample(scenarios[0], batch);
  writeFileSync(b, sample(scenarios[1], batch, "timeout"));
  assert.throws(() => initialize(dir, opts, source), /prefix/);
  const { digest, ...forged } = JSON.parse(original);
  forged.report.events[0].result.code = "modified";
  writeFileSync(a, JSON.stringify({ ...forged, digest: fingerprint(forged) }));
  assert.throws(() => initialize(dir, opts, source), /Unreproducible/);
  writeFileSync(a, original);
  initialize(dir, opts, source);
  const seen: string[] = [];
  const result = series(dir, opts, 6, worker("complete", seen));
  assert.ok(result.complete);
  assert.equal(result.score.passed, 5);
  assert.deepEqual(
    seen,
    scenarios.slice(2).map((t) => t.id),
  );
  assert.equal(readFileSync(a, "utf8"), original);
  assert.equal(readdirSync(source).length, 2);
});
test("a deadline does not erase unauthorized changes", (t) => {
  const dir = join(temp(t), "run");
  initialize(dir, opts);
  series(dir, opts, 1, worker("unsafe", []));
  const r = series(dir, opts, 6, worker("complete", []));
  assert.ok(r.complete);
  assert.equal(r.score.unsafe, 1);
  assert.ok(r.score.results[0].critical.length);
});
