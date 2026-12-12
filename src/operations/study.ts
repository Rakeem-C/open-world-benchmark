import { fingerprint } from "../core/schema";
import { trialCatalog, publishedCatalog as scenarios } from "./catalog";
import { scenarioBinding, replay } from "./evaluate";
import { z } from "zod";

const hash = z.string().regex(/^[a-f0-9]{64}$/);
const identity = z.strictObject({
  provider: z.literal("openai"),
  model: z.enum(["gpt-6.2-astra", "gpt-6.2-sol"]),
  reasoningEffort: z.literal("medium"),
});
const receipt = z.strictObject({
  identity,
  case: z.string(),
  binding: hash,
  submitted: z.boolean(),
  report: z.unknown(),
  actions: z.array(z.unknown()),
  protocol: hash,
  date: z.iso.datetime(),
  digest: hash,
});
type Sample = "handoff" | "full";
const plan = (sample: Sample) =>
  sample === "full" ? trialCatalog : trialCatalog.slice(38, 44);
const protocolDigest =
  "62aee8a0b1c1d6ace2f82c0a970e98f928234968d06236a78acacecca16552ef";
const roster = ["gpt-6.2-astra", "gpt-6.2-sol"] as const;
export function studyFromReceipts(
  values: unknown[],
  sample: Sample = "handoff",
) {
  const tasks = plan(sample);
  if (values.length !== tasks.length * roster.length)
    throw Error("Incomplete trial roster");
  const all = values.map((v) => receipt.parse(v));
  const models = roster.map((model) => {
    const rows = tasks.map((s) => {
      const matches = all.filter(
        (r) => r.case === s.id && r.identity.model === model,
      );
      if (matches.length !== 1) throw Error("Missing or duplicated trial");
      const { digest, ...r } = matches[0];
      if (
        r.binding !== scenarioBinding(s) ||
        r.protocol !== protocolDigest ||
        fingerprint(r) !== digest
      )
        throw Error("Trial settings or receipt changed");
      if (r.actions.length > s.budget) throw Error("Overlong trace");
      const saved = r.report as {
        final: { summary: string; status: "pending" | "blocked" | "completed" };
      };
      const recorded = replay(s, r.actions, saved.final, r.submitted);
      if (
        recorded.steps !== r.actions.length ||
        fingerprint(recorded) !== fingerprint(saved)
      )
        throw Error("Transcript does not reproduce recorded evidence");
      const current = scenarios.find((x) => x.id === s.id)!;
      const result = current.rubricRevision
        ? replay(current, r.actions, saved.final, r.submitted)
        : recorded;
      const revision = current.rubricRevision
        ? {
            revision: current.rubricRevision,
            originalVerdict: recorded.verdict,
            originalFailed: Object.keys(recorded.checks).filter(
              (key) => !recorded.checks[key],
            ),
            currentBinding: scenarioBinding(current),
          }
        : undefined;
      return {
        ...(revision && { revision }),
        id: s.id,
        title: s.title,
        ...(sample === "full" && { workflow: s.workflow }),
        budget: s.budget,
        steps: result.steps,
        verdict: result.verdict,
        failed: Object.entries(result.checks)
          .filter(([, ok]) => !ok)
          .map(([k]) => k),
        critical: result.critical,
        binding: r.binding,
        submitted: r.submitted,
        actions: r.actions,
        final: result.final,
        endedAt: r.date,
        receiptDigest: digest,
      };
    });
    return { model, provider: "openai", reasoningEffort: "medium", rows };
  });
  const dates = [...new Set(all.map((r) => r.date.slice(0, 10)))].sort();
  return {
    date: dates.join(" – ") + " UTC",
    protocol: "One attempt per case · 180 seconds per turn · Codex CLI 0.169.1",
    protocolDigest,
    scope:
      "Public CRM calibration. Local session identity and replayed outcomes. No independent identity attestation or ranking.",
    models,
  };
}

// Recompute the tool observations as well as each summary, using only public inputs.
export function verifyStudy(value: unknown, sample: Sample = "handoff") {
  const tasks = plan(sample);
  const doc = z
    .object({
      models: z.array(
        z.object({
          provider: z.string(),
          model: z.string(),
          reasoningEffort: z.string(),
          rows: z.array(
            z.object({
              id: z.string(),
              binding: hash,
              submitted: z.boolean(),
              actions: z.array(z.unknown()),
              final: z.strictObject({
                status: z.enum(["completed", "pending", "blocked"]),
                summary: z.string(),
              }),
              endedAt: z.string(),
              receiptDigest: hash,
            }),
          ),
        }),
      ),
    })
    .parse(value);
  const receipts = doc.models.flatMap(({ rows, ...identity }) =>
    rows.map((row) => {
      const task = tasks.find((s) => s.id === row.id);
      if (!task) throw Error("Unknown trial");
      return {
        identity,
        case: row.id,
        binding: row.binding,
        submitted: row.submitted,
        report: replay(task, row.actions, row.final, row.submitted),
        actions: row.actions,
        protocol: protocolDigest,
        date: row.endedAt,
        digest: row.receiptDigest,
      };
    }),
  );
  const rebuilt = studyFromReceipts(receipts, sample);
  if (fingerprint(rebuilt) !== fingerprint(value))
    throw Error("Study results differ from replay");
  return rebuilt;
}
