// Recompute outcomes from the recorded actions. No submitted score or state is trusted.
import { readFileSync, readdirSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fingerprint } from "../src/core/schema";
import { scenarios } from "../src/operations/scenarios";
import { version, suiteDigest } from "../src/operations/evaluate";
import { assessSuite, type Attempt } from "../src/operations/scorecard";

const dirs = process.argv.slice(2).map((d) => resolve(d));
if (!dirs.length || new Set(dirs).size !== dirs.length)
  throw Error("Supply one distinct complete pilot directory per repeat");
const attempts: Attempt[] = [];
const prior = new Map<string, string>();
for (const [index, dir] of dirs.entries()) {
  const names = readdirSync(dir)
    .filter((n) => n.endsWith(".json"))
    .sort();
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
    const runId = basename(dir) + "/" + receipt.id;
    prior.set(runId, fingerprint(receipt.report));
    attempts.push({
      runId,
      id: receipt.id,
      binding: receipt.binding,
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
      suiteDigest: suiteDigest(),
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
