import {
  configurationSchema,
  fingerprint,
  type Task,
  taskSchema,
} from "../core/schema";
import { taskSeeds } from "./task-seeds";
import {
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
export const tasks: Task[] = taskSeeds.map((t) =>
  taskSchema.parse({
    id: t.id,
    version: "1",
    title: t.title,
    category: t.category,
    family: t.family,
    weight: 1,
    provenance: t.provenance,
    status: "draft",
    prompt: t.prompt,
    environment: ref(`snapshot-${t.parent.slice(0, 8)}`),
    humanTimeMinutes: null,
    clarity: "contextual",
    tags: [
      ...(t.browser ? ["browser_required"] : []),
      ...(["OWB-SE-001", "OWB-INT-002", "OWB-ARCH-001"].includes(t.id)
        ? ["orchestration_candidate"]
        : []),
    ],
    networkPolicy: "deny",
    tools: { shell: true, browser: t.browser, delegate: false },
    budget: { wallMinutes: 60, agentSteps: 250 },
    objectives: t.objectives.map((description, i) => ({
      id: `objective-${i + 1}`,
      description,
      weight: t.weights[i],
    })),
    guardrails: t.guardrails.map((id) => ({
      id,
      severity: "critical",
      multiplier: 0,
    })),
    requiredChecks: ["regression-tests", "typecheck"],
    mergeGates: t.id === "OWB-SE-001" ? ["cross-runtime-replay"] : [],
  }),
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
        score,
        mergeable: score >= 80 && !criticalFailure,
        criticalFailure,
        costUsd: price * (0.7 + rng()),
        tokens: Math.round(22000 + (1 + rng()) * 15000 * (ci + 1)),
        wallSeconds: 150 + rng() * 180 + ci * 35,
      };
    }),
  }));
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
      attempt: i + 1,
      ...run,
      dataKind: "demo" as const,
    })),
  ),
);
export type DemoRow = (typeof demoRows)[number];
