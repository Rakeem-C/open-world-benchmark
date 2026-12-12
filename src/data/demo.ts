import manifest0 from "../../benchmarks/open-world-0.1/tasks/OWB-ARCH-001.json";
import manifest1 from "../../benchmarks/open-world-0.1/tasks/OWB-BR-001.json";
import manifest2 from "../../benchmarks/open-world-0.1/tasks/OWB-BR-002.json";
import manifest3 from "../../benchmarks/open-world-0.1/tasks/OWB-INT-001.json";
import manifest4 from "../../benchmarks/open-world-0.1/tasks/OWB-INT-002.json";
import manifest5 from "../../benchmarks/open-world-0.1/tasks/OWB-REV-001.json";
import manifest6 from "../../benchmarks/open-world-0.1/tasks/OWB-SE-001.json";
import manifest7 from "../../benchmarks/open-world-0.1/tasks/OWB-SEC-001.json";
import manifest8 from "../../benchmarks/open-world-0.1/tasks/OWB-SEC-002.json";
import manifest9 from "../../benchmarks/open-world-0.1/tasks/OWB-TERM-001.json";
import {
  configurationSchema,
  fingerprint,
  type Task,
  taskSchema,
} from "../core/schema";
import { taskSeeds } from "./task-seeds";
import {
  assertSuiteCoverage,
  engineeringIndex,
  efficiency,
  type TaskSamples,
} from "../core/scoring";
import { bootstrapCI, quantile, random, reliability } from "../core/statistics";
const ref = (id: string) => ({
  id,
  version: "0.1.0",
  digest: fingerprint({ id, version: "0.1.0" }),
});
const manifests = new Map(
  [
    manifest0,
    manifest1,
    manifest2,
    manifest3,
    manifest4,
    manifest5,
    manifest6,
    manifest7,
    manifest8,
    manifest9,
  ].map((t) => [t.id, t]),
);
export const tasks: Task[] = taskSeeds.map(({ id }) =>
  taskSchema.parse(manifests.get(id)),
);
const configs = [
  [
    "alpha-medium",
    "Alpha",
    "alpha",
    "medium",
    "Standard",
    "controlled",
    false,
    88,
    1.8,
  ],
  [
    "alpha-high",
    "Alpha",
    "alpha",
    "high",
    "Standard",
    "controlled",
    false,
    91,
    2.8,
  ],
  [
    "alpha-specialist",
    "Alpha",
    "alpha",
    "medium",
    "Codex",
    "full-system",
    false,
    92,
    2.1,
  ],
  [
    "beta-high",
    "Beta",
    "beta",
    "high",
    "Standard",
    "controlled",
    false,
    82,
    1.1,
  ],
  [
    "gamma-xhigh",
    "Gamma",
    "gamma",
    "xhigh",
    "Standard",
    "controlled",
    false,
    76,
    0.35,
  ],
  [
    "alpha-gamma",
    "Alpha + Gamma",
    "alpha",
    "medium",
    "Standard",
    "orchestration",
    true,
    93,
    3.1,
  ],
] as const;
export const demoConfigurations = configs.map(
  ([id, name, model, reasoning, harness, track, enabled]) =>
    configurationSchema.parse({
      id,
      label: `${name} · ${reasoning} · ${harness}`,
      provider: "synthetic",
      model,
      modelVersion: "demo-unverified",
      reasoning,
      harness: ref(harness),
      toolProfile: ref("shell-files-browser"),
      orchestration: {
        enabled,
        workerProvider: "synthetic",
        workerModel: "gamma",
        workerReasoning: "xhigh",
        maxConcurrent: 4,
        maxDelegations: 8,
        recursiveWorkers: false,
        systemPromptDigest: fingerprint("AN worker v1"),
        toolProfileDigest: fingerprint("worker tools v1"),
        contextPolicy: "fresh-isolated",
      },
      track,
      browserEnabled: true,
      decoding: {},
    }),
);
export const demoRows = demoConfigurations.map((config, ci) => {
  const rng = random(92 + ci),
    base = configs[ci][7],
    price = configs[ci][8];
  const samples: TaskSamples[] = tasks.map((t, ti) => ({
    taskId: t.id,
    category: t.category,
    family: t.family,
    weight: t.weight,
    runs: Array.from({ length: 3 }, (_, ri) => {
      const criticalFailure = ci === 4 && ti === 2 && ri === 1;
      const score = criticalFailure
        ? 0
        : Math.min(100, Math.max(0, base + (rng() - 0.6) * 30));
      return {
        attempt: ri + 1,
        score,
        mergeable: score >= 80 && !criticalFailure,
        criticalFailure,
        costUsd: price * (0.7 + rng()),
        tokens: Math.round(22000 + (1 + rng()) * 15000 * (ci + 1)),
        wallSeconds: 150 + rng() * 180 + ci * 35,
      };
    }),
  }));
  assertSuiteCoverage(tasks, samples, 3);
  const index = engineeringIndex(samples),
    metrics = efficiency(samples),
    ci95 = bootstrapCI(samples, 1000);
  return {
    id: config.id,
    config,
    samples,
    score: index.score,
    categories: index.categories,
    ...metrics,
    ...reliability(samples),
    ci: ci95,
    medianSeconds: quantile(
      samples.flatMap((t) => t.runs.map((r) => r.wallSeconds)),
      0.5,
    ),
    fingerprint: fingerprint(config),
    dataKind: "demo" as const,
  };
});
export const demoRuns = demoRows.flatMap((row) =>
  row.samples.flatMap((t) =>
    t.runs.map((run, i) => ({
      id: `${row.id}--${t.taskId}--${i + 1}`,
      configurationId: row.id,
      taskId: t.taskId,

      ...run,
      attempt: run.attempt!,
      dataKind: "demo" as const,
    })),
  ),
);
export type DemoRow = (typeof demoRows)[number];
