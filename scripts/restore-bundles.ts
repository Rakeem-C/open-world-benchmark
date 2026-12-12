/**
 * Offline. No checkout, working-tree copies, archive extraction, filters or
 * candidate execution. v2 may only restore exactly matching admissible trees.
 * --rebuild-v3 instead proposes new private snapshots under ignored paths.
 */
import { execFileSync } from "node:child_process";
import { lstat, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { taskSchema } from "../src/core/schema";
import { taskSeeds, type TaskSeed } from "../src/data/task-seeds";
import {
  defaultLimits,
  fileDigest,
  loadSnapshot,
  safeCandidatePath,
  snapshotDigest,
  type CandidateFile,
} from "../src/runner/artifacts";
import { auditCandidateFile, hasBlockingFinding } from "./audit-bundle";

const controls = new Set([
  "package.json",
  "package-lock.json",
  "next-env.d.ts",
  "next.config.js",
  "next.config.ts",
  "postcss.config.js",
  "tailwind.config.ts",
  "tsconfig.json",
  "middleware.ts",
  "instrumentation.ts",
  "components.json",
  "prisma/schema.prisma",
]);
export function admissible(path: string): boolean {
  try {
    safeCandidatePath(path);
  } catch {
    return false;
  }
  if (controls.has(path)) return true;
  // These are imported product modules; no backup payloads or sibling files.
  if (/^lib\/backup\/backup-(?:management|storage|utils)\.ts$/.test(path))
    return true;
  if (
    path
      .split("/")
      .some(
        (p) =>
          p.startsWith(".") ||
          /^(uploads?|site-backups|backups?|artifacts?|reports?|archives?|exports?|dumps?|private|secrets?|fixtures?|snapshots?|__snapshots__|credentials?|generated|vendor)$/i.test(
            p,
          ),
      )
  )
    return false;
  return (
    /^(app|lib|components|hooks|types|tests)\/.+\.(?:tsx?|css)$/.test(path) ||
    /^prisma\/migrations\/[A-Za-z0-9_-]+\/migration\.sql$/.test(path)
  );
}
type BlobRef = { path: string; oid: string; size: number };
const v2Excluded =
  /^(?:\.github|\.data|docs|\.vercel|backups|artifacts)\/|(?:^|\/)(?:\.env[^/]*|AGENTS\.md|CLAUDE\.md)$|\.(?:pem|key)$/i;
export function selectTree(listing: string) {
  const blobs: BlobRef[] = [];
  const seen = new Set<string>();
  let bytes = 0,
    removed = 0,
    legacyCount = 0;
  for (const line of listing.split("\0")) {
    if (!line) continue;
    const fields = /^(\d+) (\w+) ([0-9a-f]{40}) +(\d+|-)\t([\s\S]+)$/.exec(
      line,
    );
    if (!fields) throw Error("invalid-tree");
    const [, mode, kind, oid, raw, path] = fields;
    if (!v2Excluded.test(path)) legacyCount++;
    if (!admissible(path)) {
      removed++;
      continue;
    }
    const size = Number(raw);
    if (
      kind !== "blob" ||
      !["100644", "100755"].includes(mode) ||
      !Number.isSafeInteger(size) ||
      size > defaultLimits.maxFileBytes ||
      (bytes += size) > defaultLimits.maxTotalBytes ||
      blobs.length >= defaultLimits.maxFiles - 1
    )
      throw Error("invalid-source-entry");
    if (seen.has(path.toLowerCase())) throw Error("case-collision");
    seen.add(path.toLowerCase());
    blobs.push({ path, oid, size });
  }
  if (!blobs.length) throw Error("empty-source");
  return { blobs, removed, legacyCount: legacyCount + 1 };
}

function git(source: string, args: string[], input?: string) {
  return execFileSync(
    "git",
    ["--no-replace-objects", "--no-lazy-fetch", "-C", source, ...args],
    {
      input,
      windowsHide: true,
      timeout: 120000,
      maxBuffer: defaultLimits.maxTotalBytes + 2 * 1024 * 1024,
      stdio: ["pipe", "pipe", "pipe"],
    },
  );
}
export function decodeBatch(bytes: Buffer, refs: BlobRef[]): CandidateFile[] {
  let cursor = 0;
  const files = refs.map(({ oid, path, size }) => {
    const header = Buffer.from(oid + " blob " + size + "\n");
    if (!bytes.subarray(cursor, cursor + header.length).equals(header))
      throw Error("unexpected-blob");
    cursor += header.length;
    const content = bytes.subarray(cursor, cursor + size);
    cursor += size;
    if (
      bytes[cursor++] !== 10 ||
      content.includes(0) ||
      !Buffer.from(content.toString("utf8")).equals(content)
    )
      throw Error("invalid-source-bytes");
    return { path, content };
  });
  if (cursor !== bytes.length) throw Error("trailing-content");
  return files;
}
async function json(path: string) {
  return JSON.parse(await readFile(path, "utf8"));
}
async function directory(path: string) {
  try {
    await mkdir(path, { mode: 0o700 });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
  }
  const stat = await lstat(path);
  if (!stat.isDirectory() || stat.isSymbolicLink())
    throw Error("unsafe-directory");
}
async function exclusive(path: string, bytes: Buffer | string) {
  try {
    await writeFile(path, bytes, { flag: "wx", mode: 0o600 });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    const stat = await lstat(path);
    if (
      !stat.isFile() ||
      stat.nlink !== 1 ||
      stat.size !== Buffer.byteLength(bytes) ||
      !(await readFile(path)).equals(Buffer.from(bytes))
    )
      throw Error("existing-content-differs");
  }
}
const scanCache = new Map<string, string[]>();
export function screen(files: CandidateFile[], sourceFix: string | null) {
  const allowed: CandidateFile[] = [];
  const removed: { production: number; tests: number } = {
    production: 0,
    tests: 0,
  };
  for (const f of files) {
    const key = f.path + ":" + fileDigest(f.content);
    let findings = scanCache.get(key);
    if (!findings) {
      findings = auditCandidateFile(f);
      scanCache.set(key, findings);
    }
    // Per-snapshot exclusions cannot be cached across different future fixes.
    if (
      sourceFix &&
      (f.path + "\n" + f.content.toString("utf8"))
        .toLowerCase()
        .includes(sourceFix.slice(0, 8).toLowerCase())
    )
      findings = [...findings, "future-fix"];
    if (hasBlockingFinding(findings)) {
      if (f.path === "TASK.md" || controls.has(f.path))
        throw Error("blocked-required-file");
      removed[f.path.startsWith("tests/") ? "tests" : "production"]++;
    } else allowed.push(f);
  }
  return { allowed, removed };
}

async function prepare(
  seed: TaskSeed,
  source: string,
  v3: boolean,
  scanOnly: boolean,
) {
  const id = seed.id;
  const entry = id + ".json";
  const env = await json(join("environments/manifests", entry));
  const task = taskSchema.parse(
    await json(join("benchmarks/open-world-0.1/tasks", entry)),
  );
  if (
    !/^OWB-[A-Z]+-\d+$/.test(id) ||
    !/^([a-f0-9]{40})$/.test(seed.parent) ||
    (seed.sourceFix && !/^[a-f0-9]{40}$/.test(seed.sourceFix)) ||
    env.id !== id ||
    env.version !== "2" ||
    task.version !== "1" ||
    task.id !== id ||
    task.prompt !== seed.prompt ||
    env.parent !== seed.parent ||
    task.environment.id !== "snapshot-" + seed.parent.slice(0, 8) ||
    task.environment.version !== env.version ||
    env.sourceFix !== seed.sourceFix ||
    task.environment.digest !== env.environmentDigest ||
    env.provenance !== seed.provenance ||
    task.provenance !== seed.provenance ||
    env.networkPolicy !== "deny" ||
    env.promptIncludedInDigest !== true
  )
    throw Error("binding-mismatch");
  const ref = seed.sourceFix
    ? seed.sourceFix + "^1"
    : seed.parent + "^{commit}";
  if (
    git(source, ["rev-parse", "--verify", ref]).toString().trim() !==
    seed.parent
  )
    throw Error("invalid-parent");
  const tree = selectTree(
    git(source, ["ls-tree", "-r", "-l", "-z", seed.parent]).toString(),
  );
  const legacyCountMatches = tree.legacyCount === env.fileCount;
  if (!v3 && (!legacyCountMatches || tree.blobs.length + 1 !== env.fileCount))
    return {
      id,
      legacyCountMatches,
      status: "unsafe-legacy-inventory",
      executionAuthorized: false,
    };
  const bytes = git(
    source,
    ["cat-file", "--batch"],
    tree.blobs.map((b) => b.oid + "\n").join(""),
  );
  const files = decodeBatch(bytes, tree.blobs);
  files.push({ path: "TASK.md", content: Buffer.from(seed.prompt + "\n") });
  const { allowed, removed } = screen(files, seed.sourceFix);
  const digest = snapshotDigest(allowed);
  if (
    !v3 &&
    (allowed.length !== env.fileCount || digest !== env.environmentDigest)
  )
    throw Error("exact-restore-denied");
  const summary = {
    id,
    version: v3 ? "3" : "2",
    legacyCountMatches,
    fileCount: allowed.length,
    excluded: tree.removed,
    scannerExcluded: removed,
    digest,
    executionAuthorized: false,
  };
  if (scanOnly) return { ...summary, status: "scan-only" };
  const index = allowed
    .map((f) => ({ path: f.path, digest: fileDigest(f.content) }))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  let dir = resolve("environments");
  if (!(await lstat(dir)).isDirectory()) throw Error("unsafe-output");
  for (const part of ["bundles", ...(v3 ? ["v3"] : []), id, "candidate"]) {
    dir = join(dir, part);
    await directory(dir);
  }
  const folders = new Set(allowed.map((f) => dirname(f.path)));
  for (const folder of folders) {
    if (folder === ".") continue;
    let parent = dir;
    for (const part of folder.split(/[\\/]/)) {
      parent = join(parent, part);
      await directory(parent);
    }
  }
  for (let i = 0; i < allowed.length; i += 16)
    await Promise.all(
      allowed
        .slice(i, i + 16)
        .map((f) => exclusive(join(dir, f.path), f.content)),
    );
  const encoded = (data: unknown) => JSON.stringify(data, null, 2) + "\n";
  await exclusive(join(dirname(dir), "file-digests.json"), encoded(index));
  await loadSnapshot(dir, index, digest);
  if (v3) {
    const out = resolve("environments/bundles/v3-index");
    await directory(out);
    for (const kind of ["tasks", "manifests"]) await directory(join(out, kind));
    const nextEnv = {
      id,
      version: "3",
      parent: seed.parent,
      sourceFix: seed.sourceFix,
      provenance: seed.provenance,
      environmentDigest: digest,
      fileCount: allowed.length,
      excludedCount: tree.removed + removed.production + removed.tests,
      networkPolicy: "deny",
      status: "materialized-unvalidated",
      futureHistoryPresent: false,
      dependenciesInstalled: false,
      leakageReview: "path-and-secret-review-pending",
      localDataRemoved: true,
      promptIncludedInDigest: true,
      previousDigest: env.environmentDigest,
      policy: "historical-source-allowlist-v3",
      scannerExcluded: removed,
    };
    const nextTask = taskSchema.parse({
      ...task,
      status: "draft",
      version: "2",
      environment: { ...task.environment, version: "3", digest },
    });
    await exclusive(join(out, "manifests", entry), encoded(nextEnv));
    await exclusive(join(out, "tasks", entry), encoded(nextTask));
  }
  return { ...summary, status: "bytes-verified" };
}
async function main() {
  const [source, ...args] = process.argv.slice(2);
  if (
    !source ||
    args.some((arg) => !["--rebuild-v3", "--scan-only"].includes(arg))
  )
    throw Error("invalid-arguments");
  git(process.cwd(), [
    "check-ignore",
    "-q",
    "environments/bundles/v3-index/tasks/example.json",
  ]);
  for (const seed of taskSeeds) {
    try {
      const result = await prepare(
        seed,
        resolve(source),
        args.includes("--rebuild-v3"),
        args.includes("--scan-only"),
      );
      console.log(JSON.stringify(result));
      if (result.status === "unsafe-legacy-inventory") process.exitCode = 1;
    } catch (e) {
      const reason =
        e instanceof Error && /^[a-z-]{1,60}$/.test(e.message)
          ? e.message
          : "invalid-source-or-destination";
      console.log(
        JSON.stringify({
          id: seed.id,
          status: "failed",
          reason,
          executionAuthorized: false,
        }),
      );
      process.exitCode = 1;
    }
  }
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  main().catch(() => {
    console.error(
      "Usage: tsx scripts/restore-bundles.ts SOURCE_REPOSITORY [--rebuild-v3] [--scan-only]. Ignored local output required.",
    );
    process.exitCode = 1;
  });
