import { recovery } from "../src/operations/recovery";
import {
  runtimeIdentity,
  executionSchema,
} from "../src/operations/import-report";
// Recompute outcomes from the recorded actions. No submitted score or state is trusted.
import { readFileSync, readdirSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fingerprint } from "../src/core/schema";
import { scenarios as starter } from "../src/operations/scenarios";
import { version, suiteDigest } from "../src/operations/evaluate";
import { assessSuite, type Attempt } from "../src/operations/scorecard";

import { scenarios as complete } from "../src/operations/catalog";
const args = process.argv.slice(2);
const dirs = args
  .filter((d) => d !== "--full" && d !== "--recovery")
  .map((d) => resolve(d));
if (args.includes("--recovery") && args.includes("--full"))
  throw Error("Choose one suite");
const scenarios = args.includes("--recovery")
  ? recovery
  : args.includes("--full")
    ? complete
    : starter;
if (!dirs.length || new Set(dirs).size !== dirs.length)
  throw Error("Supply one distinct complete pilot directory per repeat");
const attempts: Attempt[] = [];
let execution: unknown;
let identity: unknown;
const prior = new Map<string, string>();
for (const [index, dir] of dirs.entries()) {
  const files = readdirSync(dir);
  if (files.some((f) => f.endsWith(".partial") || f.includes(".partial.")))
    throw Error(
      "Unscored checkpoint present. Inspect the interrupted run separately.",
    );
  const names = files.filter((n) => n.endsWith(".json")).sort();
  if (
    fingerprint(names) !==
    fingerprint(scenarios.map((s) => s.id + ".json").sort())
  )
    throw Error("Incorrect case roster");
  for (const name of names) {
    const { digest, ...receipt } = JSON.parse(
      readFileSync(join(dir, name), "utf8"),
    );
    if (
      receipt.kind !== "local-unverified-pilot" ||
      receipt.version !== version ||
      receipt.id + ".json" !== name ||
      fingerprint(receipt) !== digest
    )
      throw Error("Invalid pilot receipt");
    if (
      receipt.infrastructureFailure ||
      [
        "timeout",
        "spawn",
        "connector-exit",
        "surplus-output",
        "unterminated-output",
      ].includes(receipt.failure)
    )
      throw Error(
        "Infrastructure failure in " +
          receipt.id +
          ". Do not publish an incomplete run.",
      );
    const parsed = executionSchema.safeParse(receipt.execution ?? null);
    if (!parsed.success) throw Error("Invalid execution settings");
    const settings = parsed.data;
    const runtime = runtimeIdentity
      .nullish()
      .safeParse(receipt.identity ?? null);
    if (
      !runtime.success ||
      Boolean(runtime.data) !== (settings?.mode === "codex-v1")
    )
      throw Error("Invalid session identity");
    if (identity === undefined) identity = runtime.data;
    if (fingerprint(identity) !== fingerprint(runtime.data))
      throw Error("Mixed provider, model or reasoning effort across attempts");
    if (execution === undefined) execution = settings;
    if (fingerprint(settings) !== fingerprint(execution))
      throw Error("Mixed connector, execution mode or timeout across attempts");
    const submitted =
      receipt.report.checks["Submitted a final report within budget"];
    if (
      typeof submitted !== "boolean" ||
      (receipt.submitted !== undefined && receipt.submitted !== submitted)
    )
      throw Error("Mismatched final response status");
    const runId = receipt.runId ?? basename(dir) + "/" + receipt.id;
    prior.set(runId, fingerprint(receipt.report));
    attempts.push({
      runId,
      id: receipt.id,
      binding: receipt.binding,
      submitted,
      attempt: index + 1,
      actions: receipt.report.events.map((e: { action: unknown }) => e.action),
      final: receipt.report.final,
    });
  }
}
const { observations, ...summary } = assessSuite(
  scenarios,
  dirs.length,
  attempts,
);
for (const o of observations)
  if (prior.get(o.runId) !== fingerprint(o.report))
    throw Error(
      "Replay mismatch for " +
        o.id +
        "; inspect the original rubric and engine revisions",
    );
console.log(
  JSON.stringify(
    {
      version,
      kind: "unverified diagnostic",
      suiteDigest: suiteDigest(scenarios),
      execution,
      identity,
      ...summary,
      results: observations.map(({ id, attempt, report: r }) => ({
        id,
        attempt,
        steps: r.steps,
        verdict: r.verdict,
        failed: Object.keys(r.checks).filter((k) => !r.checks[k]),
        critical: r.critical,
      })),
    },
    null,
    2,
  ),
);
