import { readFileSync, readdirSync, writeFileSync, lstatSync } from "node:fs";
import { join, resolve } from "node:path";
import { fingerprint } from "../src/core/schema";
import {
  modelDeadline,
  suiteDigest,
  version,
} from "../src/operations/evaluate";
import {
  runtimeIdentity,
  executionSchema,
} from "../src/operations/import-report";
import { replayRecordedCases } from "../src/operations/judgment-study";
import { shift } from "../src/operations/shift";
import { callStudy } from "../src/operations/call-study";
import { desk, region } from "../src/operations/desk";
import { field } from "../src/operations/field";
import type { Scenario } from "../src/operations/types";

function read(file: string) {
  if (!lstatSync(file).isFile()) throw Error();
  return JSON.parse(readFileSync(file, "utf8"));
}
function pack(root: string, plan: Scenario[], probe: boolean) {
  let execution,
    sharedHash = "";
  const diagnostics: unknown[] = [];
  const batches = new Set<string>();
  const models = ["astra", "sol"].map((variant) => {
    const identity = {
      provider: "openai",
      model: "gpt-6.2-" + variant,
      reasoningEffort: "medium",
    };
    const folder = join(root, variant);
    if (
      readdirSync(folder).some(
        (f) =>
          !["status.ndjson", "series.json"].includes(f) &&
          !plan.some((t) => t.id === f),
      )
    )
      throw Error();
    const cases = plan.map((t) => {
      const location = join(folder, t.id, "artifacts", "operator");
      const attempts = readdirSync(location);
      if (attempts.length !== 1 || batches.has(attempts[0])) throw Error();
      const batch = attempts[0];
      batches.add(batch);
      const dir = join(location, batch);
      if (!lstatSync(dir).isDirectory()) throw Error();
      const files = readdirSync(dir);
      const timeout = files.includes(t.id + ".partial");
      const name = t.id + (timeout ? ".partial" : ".json");
      if (
        !files.includes(name) ||
        files.length !== (probe ? 2 : 1) ||
        (probe && timeout)
      )
        throw Error();
      const { digest, ...source } = read(join(dir, name));
      const actual = runtimeIdentity.parse(source.identity);
      const settings = executionSchema.parse(source.execution);
      if (
        !settings ||
        settings.mode !== "codex-v1" ||
        settings.timeoutMs !== modelDeadline(plan) ||
        (sharedHash && settings.connectorSha256 !== sharedHash) ||
        source.id !== t.id ||
        source.version !== version ||
        source.runId !== batch + "/" + t.id ||
        source.infrastructureFailure ||
        source.failure ||
        fingerprint(source) !== digest ||
        actual.model !== identity.model ||
        actual.provider !== identity.provider ||
        actual.reasoningEffort !== identity.reasoningEffort
      )
        throw Error();
      sharedHash = settings.connectorSha256;
      execution = settings;
      if (
        timeout
          ? source.status !== "timeout" ||
            source.finish !== null ||
            source.kind !== "unscored-checkpoint-v1"
          : source.kind !== "local-unverified-pilot" ||
            typeof source.submitted !== "boolean"
      )
        throw Error();
      if (probe) diagnostics.push(read(join(dir, t.id + ".diagnostic")));
      const events = timeout ? source.events : source.report.events;
      return {
        id: t.id,
        batch,
        binding: source.binding,
        digest,
        actions: events.map((e: { action: unknown }) => e.action),
        timeout,
        ...(!timeout && !source.submitted
          ? events.length === t.budget
            ? { exhausted: true }
            : { earlyEnd: true }
          : {}),
        final: !timeout && source.submitted ? source.report.final : null,
      };
    });
    return { identity, cases };
  });
  const trials = { suiteDigest: suiteDigest(plan), execution, models };
  replayRecordedCases(trials, plan, () => ({}));
  return { trials, diagnostics };
}
try {
  const [mode, root, out, ...extra] = process.argv.slice(2);
  if (
    !root ||
    !out ||
    extra.length ||
    ![
      "--field",
      "--desk",
      "--region",
      "--dispatch-repeat",
      "--diagnostics",
    ].includes(mode)
  )
    throw Error();
  const data =
    mode === "--dispatch-repeat"
      ? pack(
          resolve(root),
          field.filter((t) => t.workflow === "Dispatch recovery"),
          false,
        ).trials
      : mode === "--region"
        ? pack(resolve(root), region, false).trials
        : mode === "--desk"
          ? pack(resolve(root), desk, false).trials
          : mode === "--field"
            ? pack(resolve(root), field, false).trials
            : {
                kind: "shift-call-study-v1",
                baseline: "a4c422a6e7e6a50c7aeba26a6fac935f588e075c",
                original: pack(resolve(root, "audit-a"), shift, true),
                clarified: pack(resolve(root, "audit-b"), shift, true),
              };
  if (mode === "--diagnostics") callStudy(data);
  writeFileSync(resolve(out), JSON.stringify(data) + "\n", {
    flag: "wx",
    mode: 0o600,
  });
  console.log(
    "Verified two complete model rosters for each condition. Archived digest",
    fingerprint(data),
  );
} catch {
  console.error(
    "Cannot archive an incomplete, inconsistent, previously exported or interrupted run. Usage: pack-trials.ts --field|--desk|--region|--dispatch-repeat|--diagnostics ROOT NEW_ARTIFACT",
  );
  process.exitCode = 1;
}
