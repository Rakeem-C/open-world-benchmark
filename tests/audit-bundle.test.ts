import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdir, mkdtemp, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import {
  auditCandidateFile,
  auditFiles,
  auditBundles,
  hasBlockingFinding,
} from "../scripts/audit-bundle";
import { taskSeeds } from "../src/data/task-seeds";
import { fileDigest, snapshotDigest } from "../src/runner/artifacts";

const seed = taskSeeds.find((t) => t.id === "OWB-INT-001")!;
const file = (path: string, source: string) => ({
  path,
  content: Buffer.from(source),
});
const blocked = (path: string, source = "") =>
  hasBlockingFinding(auditCandidateFile(file(path, source), seed.sourceFix));

test("static audit blocks operational records, likely credentials, binaries and answer material", () => {
  for (const path of [
    "site-backups/sample.ts",
    "Uploads/dump.sql",
    "ops/archive.ts",
    "recordings/fake.wav",
    "hidden/run.ts",
    "sample.patch",
    "tests/grader.ts",
    "../escape.ts",
    ".env.local",
    "app/secrets/demo.ts",
  ])
    assert.ok(blocked(path), path);
  for (const source of [
    "\0fake",
    "-----BEGIN PRIVATE KEY-----",
    "clientSecret: 'synthetic-only'",
    "AC" + "a".repeat(32),
    "demo://test:synthetic-value@invalid.test",
    "gold solution",
    seed.sourceFix!.slice(0, 8),
  ])
    assert.equal(blocked("lib/a.ts", source), true);
  assert.ok(
    hasBlockingFinding(
      auditCandidateFile({ path: "lib/x.ts", content: Buffer.from([255]) }),
    ),
  );
});

test("source routes remain scannable and a safe path never bypasses content checks", () => {
  for (const path of [
    "app/api/calls/logs/[id]/recording/route.ts",
    "lib/assistant/answer-builder.ts",
    "lib/assistant/answer-lead-question.ts",
    "lib/backup/backup-management.ts",
    "lib/backup/backup-storage.ts",
    "lib/backup/backup-utils.ts",
  ]) {
    assert.equal(blocked(path, "// public product source"), false);
    assert.equal(blocked(path, "// hidden grader"), true);
  }
  assert.equal(blocked("app/api/calls/logs/[id]/recording/data.log"), true);
});

test("report includes fixed categories only, keeps PII, provider and test reviews separate and never authorizes", () => {
  const report = auditFiles(
    [
      file("TASK.md", seed.prompt + "\n"),
      file(
        "tests/opaque-marker.test.ts",
        "test@example.invalid 30003 +12025550123 twilio",
      ),
      file("lib/other.ts", "/* opt-out */"),
      file("lib/secret-marker.ts", "apiKey: 'fixture-12345'"),
      file("lib/never.ts", "executed = true; throw Error('never')"),
    ],
    seed,
  );
  assert.equal(report.blocked, 1);
  assert.equal(report.counts["contact-review"], 1);
  assert.equal(report.counts["provider-review"], 1);
  assert.equal(report.counts["test-review"], 1);
  assert.equal(report.testTopicMatches, 1);
  assert.equal(report.sourceTopicMatches, 1);
  assert.equal(report.executionAuthorized, false);
  assert.equal(report.requiresSemanticReview, true);
  assert.doesNotMatch(
    JSON.stringify(report),
    /marker|example\.invalid|12025550|fixture-12345|never\.ts|30003/,
  );
});

test("v3 inventory distinguishes verified bytes from authorization and rejects altered prompts or file contents", async (t) => {
  const prefix = join(process.cwd(), ".audit-test-");
  const root = await mkdtemp(prefix);
  t.after(async () => {
    assert.ok(root.startsWith(prefix) && root.length === prefix.length + 6);
    await rm(root, { recursive: true, force: true });
  });
  const bundles = join(root, "environments/bundles");
  const index = join(bundles, "v3-index/manifests");
  const dir = join(bundles, "v3", seed.id);
  await mkdir(index, { recursive: true });
  await mkdir(join(dir, "candidate"), { recursive: true });
  const manifest = join(index, seed.id + ".json");
  async function write(prompt: string) {
    const item = file("TASK.md", prompt);
    await writeFile(join(dir, "candidate", item.path), item.content);
    await writeFile(
      join(dir, "file-digests.json"),
      JSON.stringify([{ path: item.path, digest: fileDigest(item.content) }]),
    );
    await writeFile(
      manifest,
      JSON.stringify({
        version: "3",
        id: seed.id,
        parent: seed.parent,
        sourceFix: seed.sourceFix,
        fileCount: 1,
        environmentDigest: snapshotDigest([item]),
      }),
    );
  }
  await write(seed.prompt + "\n");
  const report = await auditBundles(root, "3");
  assert.equal(report.reviewedInventories, 1);
  assert.equal(report.leakageCleared, false);
  assert.equal(report.executionAuthorized, false);
  assert.equal(
    report.tasks.find((t) => t.id === seed.id)?.status,
    "review-required",
  );
  await writeFile(join(dir, "candidate/TASK.md"), "untrusted marker");
  assert.equal((await auditBundles(root, "3")).reviewedInventories, 0);
  await write("other prompt");
  assert.equal((await auditBundles(root, "3")).reviewedInventories, 0);
  await write(seed.prompt + "\n");
  await writeFile(manifest, '{"malformed-secret-marker"');
  const invalid = await auditBundles(root, "3");
  assert.equal(invalid.reviewedInventories, 0);
  assert.doesNotMatch(
    JSON.stringify(invalid),
    /malformed-secret-marker|TASK\.md/,
  );
});
test("differentiate review priorities without recording contact literals", () => {
  const reserved = auditCandidateFile(
    file("app/a.ts", "fake@example.org other@demo.test"),
  );
  assert.ok(reserved.includes("contact-review"));
  assert.ok(!reserved.includes("nonreserved-email-review"));
  const other = auditCandidateFile(
    file("app/b.ts", "fake@example.com a@synthetic.localdemo +12025550123"),
  );
  assert.ok(other.includes("nonreserved-email-review"));
  assert.ok(other.includes("international-number-review"));
  assert.doesNotMatch(JSON.stringify(other), /synthetic|12025550123/);
});
