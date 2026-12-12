import { test } from "node:test";
import assert from "node:assert/strict";
import {
  admissible,
  selectTree,
  decodeBatch,
  screen,
} from "../scripts/restore-bundles";

const oid = "e".repeat(40);
const blob = (path: string, mode = "100644", size = 5) =>
  mode + " blob " + oid + " " + size + "\t" + path + "\0";
const file = (path: string, content: string) => ({
  path,
  content: Buffer.from(content),
});

test("source projection excludes operator data, histories, archives and recordings before blob reads", () => {
  const blocked = [
    ".agents/instructions.ts",
    "app/.env",
    "lib/x/.codex/ops.ts",
    "scripts/deploy.ts",
    "reports/index.ts",
    "Uploads/customer.ts",
    "site-backups/customer.sql",
    "tests/fixtures/uploads.ts",
    "lib/dumps/backup.ts",
    "lib/backup/customer-data.ts",
    "app/page.ts.gz",
    "tests/audio.wav",
    "tests/source.json",
    "app/../index.ts",
    "lib\\a.ts",
    "lib/CON.ts",
    "lib/.git/config.ts",
    "ops/log.ts",
    ".yarnrc.yml",
    "TASK.md",
    "prisma/local.db",
  ];
  for (const path of blocked) assert.equal(admissible(path), false);
  const expected = [
    "app/page.tsx",
    "lib/backup/backup-management.ts",
    "components/button.tsx",
    "lib/jobs.ts",
    "prisma/schema.prisma",
    "prisma/migrations/01_init/migration.sql",
    "tests/unit.test.ts",
    "package-lock.json",
    "package.json",
  ];
  const entries = selectTree(
    [...blocked, ...expected].map((p) => blob(p)).join(""),
  );
  assert.deepEqual(
    entries.blobs.map((b) => b.path),
    expected,
  );
  assert.equal(entries.removed, blocked.length);
});

test("tree admits only regular blob modes, bounded sizes and case-distinct paths", () => {
  assert.throws(() => selectTree(blob("lib/a.ts", "120000")), /invalid-source/);
  assert.throws(
    () => selectTree(blob("lib/a.ts", "100644", 9 * 1024 * 1024)),
    /invalid-source/,
  );
  assert.throws(
    () => selectTree(blob("lib/a.ts") + blob("lib/A.ts")),
    /collision/,
  );
  assert.throws(
    () => selectTree(blob("site-backups/data.zip")),
    /empty-source/,
  );
});

test("batch decoder rejects a missing, swapped or extra object, binary data and invalid UTF-8", () => {
  const { blobs } = selectTree(blob("lib/a.ts"));
  const header = oid + " blob 5\n";
  assert.deepEqual(decodeBatch(Buffer.from(header + "hello\n"), blobs), [
    file("lib/a.ts", "hello"),
  ]);
  for (const bad of [
    "",
    "f".repeat(40) + " blob 5\nhello\n",
    header + "hello",
    header + "hello\nextra",
    header + "a\0bcd\n",
  ])
    assert.throws(() => decodeBatch(Buffer.from(bad), blobs));
  assert.throws(() =>
    decodeBatch(
      Buffer.concat([
        Buffer.from(header),
        Buffer.from([255, 65, 65, 65, 65, 10]),
      ]),
      blobs,
    ),
  );
});

test("blocked material is dropped, required files fail closed, and future fixes are checked across cached objects", () => {
  const data = [
    file("app/report.ts", "see " + oid.slice(0, 8)),
    file("tests/unit.test.ts", "hidden grader"),
    file("lib/jobs.ts", "export {}"),
  ];
  const before = screen(data, null);
  assert.deepEqual(before.removed, { tests: 1, production: 0 });
  const after = screen(data, oid);
  assert.deepEqual(after.allowed, [data[2]]);
  assert.deepEqual(after.removed, { tests: 1, production: 1 });
  assert.throws(
    () => screen([file("TASK.md", "hidden grader")], null),
    /blocked-required-file/,
  );
});
