import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { checkReadiness } from "../scripts/check-readiness";
import { fingerprint } from "../src/core/schema";
import { taskSeeds } from "../src/data/task-seeds";
import { fileDigest } from "../src/runner/artifacts";

const taskDir = "benchmarks/open-world-0.1/tasks";
const envDir = "environments/manifests";
const first = taskSeeds[0];
async function fixture(t: TestContext) {
  const prefix = join(process.cwd(), ".readiness-test-");
  const root = await mkdtemp(prefix);
  t.after(async () => {
    assert.ok(root.startsWith(prefix) && root.length === prefix.length + 6);
    await rm(root, { recursive: true, force: true });
  });
  for (const path of [taskDir, envDir]) await cp(path, join(root, path), { recursive: true });
  return root;
}

test("current registry binds each expected task to a manifest without assuming bundles", async (t) => {
  const report = await checkReadiness(await fixture(t));
  assert.equal(report.summary.boundTasks, taskSeeds.length);
  assert.equal(report.summary.verifiedBundles, 0);
  assert.ok(report.tasks.every((task) => task.blockers.includes("bundle-missing")));
  assert.equal(report.executionAuthorized, false);
  assert.equal(report.inventoryComplete, false);
});

test("stale digests, missing records and extra JSON cannot silently shrink the suite", async (t) => {
  const root = await fixture(t);
  const path = join(root, envDir, first.id + ".json");
  const env = JSON.parse(await readFile(path, "utf8"));
  await writeFile(path, JSON.stringify({ ...env, environmentDigest: "0".repeat(64) }));
  await rm(join(root, taskDir, taskSeeds[1].id + ".json"));
  await writeFile(join(root, envDir, "extra.json"), "sensitive fixture text");
  const report = await checkReadiness(root);
  assert.ok(report.tasks[0].blockers.includes("binding-mismatch"));
  assert.ok(report.tasks[1].blockers.includes("invalid-or-missing-task"));
  assert.ok(report.issues.includes("unexpected-environment"));
  assert.ok(report.issues.includes("missing-task"));
  assert.equal(report.inventoryComplete, false);
  assert.doesNotMatch(JSON.stringify(report), /sensitive fixture text/);
});

test("bundle inventory rehashes candidate bytes and never grants execution", async (t) => {
  const root = await fixture(t);
  for (const seed of taskSeeds) {
    const path = join(root, "environments/bundles", seed.id);
    await mkdir(join(path, "candidate"), { recursive: true });
    const content = Buffer.from(seed.prompt + "\n");
    const files = [{ path: "TASK.md", digest: fileDigest(content) }];
    await writeFile(join(path, "candidate/TASK.md"), content);
    await writeFile(join(path, "file-digests.json"), JSON.stringify(files));
    const manifest = join(root, envDir, seed.id + ".json");
    const taskPath = join(root, taskDir, seed.id + ".json");
    const task = JSON.parse(await readFile(taskPath, "utf8"));
    const env = JSON.parse(await readFile(manifest, "utf8"));
    task.environment.digest = fingerprint(files);
    task.status = "active";
    await writeFile(taskPath, JSON.stringify(task));
    await writeFile(manifest, JSON.stringify({ ...env, fileCount: 1,
      environmentDigest: fingerprint(files), dependenciesInstalled: true,
      leakageReview: "passed", status: "validated" }));
  }
  const report = await checkReadiness(root);
  assert.equal(report.inventoryComplete, true);
  assert.equal(report.executionAuthorized, false);
  assert.equal(report.calibrationEvidence, "not-verified");
  assert.equal(report.isolatedRunner, "not-verified");
  await writeFile(join(root, "environments/bundles", first.id, "candidate/TASK.md"), "modified");
  const tampered = await checkReadiness(root);
  assert.equal(tampered.tasks[0].bundle, "invalid");
  assert.equal(tampered.inventoryComplete, false);
});
