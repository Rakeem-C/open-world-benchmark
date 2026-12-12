/** Offline inventory only. No code in a candidate snapshot is executed. */
import { lstat, readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { taskSchema } from "../src/core/schema";
import { taskSeeds, type TaskSeed } from "../src/data/task-seeds";
import { loadSnapshot } from "../src/runner/artifacts";

const environmentSchema = z.object({
  id: z.string(),
  version: z.string().min(1),
  parent: z.string().regex(/^[a-f0-9]{40}$/),
  sourceFix: z.string().regex(/^[a-f0-9]{40}$/).nullable(),
  provenance: z.string(),
  environmentDigest: z.string().regex(/^[a-f0-9]{64}$/),
  fileCount: z.number().int().positive(),
  networkPolicy: z.literal("deny"),
  futureHistoryPresent: z.literal(false),
  localDataRemoved: z.literal(true),
  promptIncludedInDigest: z.literal(true),
  status: z.string(),
  dependenciesInstalled: z.boolean(),
  leakageReview: z.string(),
});

async function json(path: string): Promise<unknown> {
  const stat = await lstat(path);
  if (!stat.isFile() || stat.size > 4 * 1024 * 1024) throw Error();
  return JSON.parse(await readFile(path, "utf8"));
}

async function plainDirectory(path: string) {
  if (!(await lstat(path)).isDirectory()) throw Error();
}

async function inspectBundle(
  root: string,
  seed: TaskSeed,
  env: z.infer<typeof environmentSchema> | undefined,
) {
  const base = join(root, "environments", "bundles");
  const dir = join(base, seed.id);
  try {
    await plainDirectory(base);
    await plainDirectory(dir);
    await plainDirectory(join(dir, "candidate"));
    const files = await json(join(dir, "file-digests.json"));
    if (!env) return "unverified";
    const snapshot = await loadSnapshot(join(dir, "candidate"), files, env.environmentDigest);
    const prompt = snapshot.find((f) => f.path === "TASK.md");
    if (snapshot.length !== env.fileCount || !prompt?.content.equals(Buffer.from(seed.prompt + "\n")))
      return "invalid";
    return "verified";
  } catch (error) {
    return (error as NodeJS.ErrnoException)?.code === "ENOENT" ? "missing" : "invalid";
  }
}

export async function checkReadiness(root: string) {
  const tasksDir = join(root, "benchmarks", "open-world-0.1", "tasks");
  const envDir = join(root, "environments", "manifests");
  const issues: string[] = [];
  const expected = new Set(taskSeeds.map((seed) => seed.id + ".json"));
  if (!expected.size || expected.size !== taskSeeds.length ||
      taskSeeds.some((seed) => !/^OWB-[A-Z]+-\d+$/.test(seed.id))) throw Error();
  for (const path of ["benchmarks", "benchmarks/open-world-0.1", "environments"])
    await plainDirectory(join(root, path));
  for (const [dir, kind] of [[tasksDir, "task"], [envDir, "environment"]]) {
    await plainDirectory(dir);
    const names = await readdir(dir);
    if (names.some((name) => /\.json$/i.test(name) && !expected.has(name)))
      issues.push("unexpected-" + kind);
    if ([...expected].some((name) => !names.includes(name))) issues.push("missing-" + kind);
  }
  const tasks = [];
  // Process sequentially to bound memory when snapshots are present.
  for (const seed of taskSeeds) {
    const name = seed.id + ".json";
    const blockers: string[] = [];
    const task = taskSchema.safeParse(await json(join(tasksDir, name)).catch(() => null)).data;
    const env = environmentSchema.safeParse(await json(join(envDir, name)).catch(() => null)).data;
    if (!task) blockers.push("invalid-or-missing-task");
    if (!env) blockers.push("invalid-or-missing-environment");
    const bound = Boolean(task && env && task.id === seed.id && env.id === seed.id &&
      task.environment.id === "snapshot-" + seed.parent.slice(0, 8) &&
      task.environment.version === env.version && task.environment.digest === env.environmentDigest &&
      env.parent === seed.parent && env.sourceFix === seed.sourceFix &&
      env.provenance === seed.provenance && task.provenance === seed.provenance &&
      task.category === seed.category && task.family === seed.family &&
      task.tools.browser === seed.browser && task.prompt === seed.prompt);
    if (!bound) blockers.push("binding-mismatch");
    if (task && task.status !== "active") blockers.push("task-not-active");
    if (env && !env.dependenciesInstalled) blockers.push("dependencies-not-installed");
    if (env && env.leakageReview !== "passed") blockers.push("leakage-review-not-passed");
    if (env && env.status !== "validated") blockers.push("environment-not-validated");
    const bundle = await inspectBundle(root, seed, env);
    if (bundle !== "verified") blockers.push("bundle-" + bundle);
    tasks.push({ id: seed.id, status: task?.status ?? "unknown", bound, bundle, blockers });
  }
  return {
    scope: "offline-inventory",
    executionAuthorized: false,
    calibrationEvidence: "not-verified",
    isolatedRunner: "not-verified",
    inventoryComplete: !issues.length && tasks.every((t) => !t.blockers.length),
    summary: {
      expectedTasks: expected.size,
      boundTasks: tasks.filter((t) => t.bound).length,
      draftTasks: tasks.filter((t) => t.status === "draft").length,
      verifiedBundles: tasks.filter((t) => t.bundle === "verified").length,
    },
    issues,
    tasks,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const report = await checkReadiness(process.cwd());
    console.log(JSON.stringify(report, null, 2));
    if (!report.inventoryComplete) process.exitCode = 1;
  } catch {
    console.log(JSON.stringify({ inventoryComplete: false, executionAuthorized: false,
      issues: ["unreadable-or-invalid-inventory"] }));
    process.exitCode = 1;
  }
}
