import { z } from "zod";
import { createHash } from "node:crypto";

export const categories = [
  "software-engineering",
  "architecture-evolution",
  "agentic-execution",
  "review-safety",
] as const;
export const categorySchema = z.enum(categories);
const id = z.string().min(1);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const version = z.string().min(1);
const weight = z.number().finite().positive();
export const referenceSchema = z.object({ id, version, digest }).strict();
export const orchestrationSchema = z
  .object({
    enabled: z.boolean(),
    workerProvider: z.literal("synthetic"),
    workerModel: z.literal("gamma"),
    workerReasoning: z.literal("xhigh"),
    maxConcurrent: z.literal(4),
    maxDelegations: z.literal(8),
    recursiveWorkers: z.literal(false),
    systemPromptDigest: digest,
    toolProfileDigest: digest,
    contextPolicy: z.literal("fresh-isolated"),
  })
  .strict();
export const configurationSchema = z
  .object({
    id,
    label: id,
    provider: id,
    model: id,
    modelVersion: version,
    reasoning: id,
    harness: referenceSchema,
    toolProfile: referenceSchema,
    orchestration: orchestrationSchema,
    track: z.enum(["controlled", "full-system", "orchestration"]),
    browserEnabled: z.boolean(),
    decoding: z.record(
      z.string(),
      z.union([z.string(), z.number().finite(), z.boolean(), z.null()]),
    ),
  })
  .strict();
export const taskSchema = z
  .object({
    id,
    version,
    title: id,
    category: categorySchema,
    family: id,
    weight,
    provenance: z.enum([
      "HISTORICAL_REPLAY",
      "HISTORICAL_VARIANT",
      "SEEDED_REALISTIC",
    ]),
    status: z.enum(["draft", "under-review", "active", "retired"]),
    prompt: id,
    environment: referenceSchema,
    humanTimeMinutes: z.number().positive().nullable(),
    clarity: z.enum(["explicit", "contextual", "ambiguity-sensitive"]),
    tags: z.array(id),
    networkPolicy: z.literal("deny"),
    tools: z
      .object({
        shell: z.boolean(),
        browser: z.boolean(),
        delegate: z.boolean(),
      })
      .strict(),
    budget: z
      .object({ wallMinutes: weight, agentSteps: z.number().int().positive() })
      .strict(),
    objectives: z
      .array(z.object({ id, description: id, weight }).strict())
      .min(1),
    guardrails: z.array(
      z
        .object({
          id,
          severity: z.enum(["critical", "major", "minor"]),
          multiplier: z.number().min(0).max(1),
        })
        .strict(),
    ),
    requiredChecks: z.array(id).min(1),
    mergeGates: z.array(id),
  })
  .strict()
  .superRefine((task, ctx) => {
    for (const key of ["objectives", "guardrails"] as const) {
      if (new Set(task[key].map((x) => x.id)).size !== task[key].length)
        ctx.addIssue({ code: "custom", message: `Duplicate ${key} IDs` });
    }
    for (const key of ["requiredChecks", "mergeGates"] as const) {
      if (new Set(task[key]).size !== task[key].length)
        ctx.addIssue({ code: "custom", message: `Duplicate ${key}` });
    }
  });
export const benchmarkSchema = z
  .object({
    id,
    version,
    scoringVersion: version,
    runnerVersion: version,
    mergeThreshold: z.number().min(0).max(100),
    repeats: z.number().int().positive(),
    categoryWeights: z
      .object({
        "software-engineering": weight,
        "architecture-evolution": weight,
        "agentic-execution": weight,
        "review-safety": weight,
      })
      .strict(),
    tasks: z.array(referenceSchema).min(1),
  })
  .strict()
  .refine(
    (x) =>
      Math.abs(
        Object.values(x.categoryWeights).reduce((a, b) => a + b, 0) - 1,
      ) < 1e-9,
    "Category weights must sum to one",
  );
export const evidenceSchema = z
  .object({
    objectives: z.record(id, z.number().finite().min(0).max(1)),
    guardrails: z.record(id, z.boolean()),
    checks: z.record(id, z.boolean()),
    mergeGates: z.record(id, z.boolean()),
  })
  .strict();
export const metricsSchema = z
  .object({
    inputTokens: z.number().int().nonnegative(),
    outputTokens: z.number().int().nonnegative(),
    cachedInputTokens: z.number().int().nonnegative(),
    costUsd: z.number().finite().nonnegative().nullable(),
    wallSeconds: z.number().finite().nonnegative(),
    toolCalls: z.number().int().nonnegative(),
    browserActions: z.number().int().nonnegative(),
    terminalActions: z.number().int().nonnegative(),
    delegations: z.number().int().nonnegative(),
    humanInterventions: z.number().int().nonnegative(),
    retries: z.number().int().nonnegative(),
  })
  .strict()
  .refine(
    (x) => x.cachedInputTokens <= x.inputTokens,
    "Cached input is a subset of input tokens",
  );
export const runIdentitySchema = z
  .object({
    configuration: configurationSchema,
    task: referenceSchema,
    environment: referenceSchema,
    benchmark: referenceSchema,
    scoringVersion: version,
    runnerVersion: version,
  })
  .strict();
export type Task = z.infer<typeof taskSchema>;
export type Configuration = z.infer<typeof configurationSchema>;
export type Evidence = z.infer<typeof evidenceSchema>;
export type Metrics = z.infer<typeof metricsSchema>;
export type Category = (typeof categories)[number];

/** Canonical JSON rejects values JSON would silently lose or coerce. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value === "boolean" || typeof value === "string")
    return JSON.stringify(value);
  if (typeof value === "number" && Number.isFinite(value))
    return JSON.stringify(value);
  if (Array.isArray(value))
    return "[" + Array.from(value, canonicalJson).join(",") + "]";
  if (
    typeof value === "object" &&
    value !== null &&
    Object.getPrototypeOf(value) === Object.prototype
  ) {
    return (
      "{" +
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => JSON.stringify(k) + ":" + canonicalJson(v))
        .join(",") +
      "}"
    );
  }
  throw new Error("Unsupported canonical JSON value");
}
export function fingerprint(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}
export function immutable<T>(value: T): Readonly<T> {
  const copy = JSON.parse(canonicalJson(value)) as T;
  function freeze(item: unknown) {
    if (item && typeof item === "object") {
      Object.values(item).forEach(freeze);
      Object.freeze(item);
    }
  }
  freeze(copy);
  return copy;
}
