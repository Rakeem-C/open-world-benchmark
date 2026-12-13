import {
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  lstatSync,
} from "node:fs";
import { join, basename } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { version, replay, scenarioBinding, suiteDigest } from "./evaluate";
import { runtimeIdentity } from "./import-report";
import { inspectCheckpoint } from "./checkpoint";
import { assessSuite, type Attempt } from "./scorecard";
import type { Scenario } from "./types";
import { fingerprint } from "../core/schema";

type Identity = z.infer<typeof runtimeIdentity>;
type Settings = {
  plan: Scenario[];
  identity: Identity;
  connectorSha256: string;
};
const uuid = z.uuid();
function read(path: string) {
  if (!lstatSync(path).isFile()) throw Error("Expected a regular receipt");
  return JSON.parse(readFileSync(path, "utf8"));
}
function children(dir: string) {
  if (!lstatSync(dir).isDirectory()) throw Error("Expected a run directory");
  return readdirSync(dir);
}
function only(dir: string) {
  const files = children(dir);
  if (files.length !== 1)
    throw Error(
      "Missing or ambiguous evidence. Stop and inspect the original attempt.",
    );
  return files[0];
}
function execution(opts: Settings) {
  return {
    mode: "codex-v1" as const,
    timeoutMs: 180000,
    connectorSha256: opts.connectorSha256,
  };
}
function binding(opts: Settings) {
  return {
    kind: "crm-series-v1",
    version,
    suiteDigest: suiteDigest(opts.plan),
    identity: opts.identity,
    execution: execution(opts),
  };
}
function validate(
  opts: Settings,
  t: Scenario,
  run: string,
  name: string,
  raw: any,
) {
  const { digest, ...body } = raw;
  const timeout = name === t.id + ".partial";
  if (
    !uuid.safeParse(run).success ||
    body.runId !== run + "/" + t.id ||
    body.id !== t.id ||
    body.version !== version ||
    body.binding !== scenarioBinding(t) ||
    fingerprint(body) !== digest ||
    !isDeepStrictEqual(body.execution, execution(opts)) ||
    !isDeepStrictEqual(runtimeIdentity.parse(body.identity), opts.identity)
  )
    throw Error("Receipt, runtime identity or execution settings changed");
  let events, final, submitted;
  if (timeout) {
    const info = inspectCheckpoint(raw);
    if (info.status !== "timeout" || info.finishRecorded)
      throw Error(
        "Unresolved interruption or unconfirmed finish. Inspect the original attempt.",
      );
    events = body.events;
    final = { status: "pending" as const, summary: "" };
    submitted = false;
  } else {
    if (
      name !== t.id + ".json" ||
      body.kind !== "local-unverified-pilot" ||
      body.infrastructureFailure ||
      body.failure ||
      typeof body.submitted !== "boolean"
    )
      throw Error("Invalid completed attempt");
    events = body.report.events;
    final = body.report.final;
    submitted = body.submitted;
  }
  if (!Array.isArray(events) || events.length > t.budget)
    throw Error("Invalid trace length");
  const actions = events.map((e) => e.action);
  const report = replay(t, actions, final, submitted);
  if (
    !isDeepStrictEqual(events, report.events) ||
    (!timeout && !isDeepStrictEqual(report, body.report))
  )
    throw Error("Unreproducible attempt");
  const attempt: Attempt = {
    id: t.id,
    attempt: 1,
    runId: body.runId,
    binding: body.binding,
    actions,
    final,
    submitted,
  };
  return { attempt, timeout };
}
function slot(dir: string, t: Scenario) {
  return join(dir, t.id, "artifacts", "operator");
}
function load(dir: string, opts: Settings, t: Scenario) {
  const parent = slot(dir, t),
    run = only(parent),
    folder = join(parent, run),
    name = only(folder);
  return validate(opts, t, run, name, read(join(folder, name)));
}
function write(file: string, data: unknown) {
  writeFileSync(file, JSON.stringify(data), {
    flag: "wx",
    mode: 0o600,
    flush: true,
  });
}
// Import only an ordered prefix of one stopped native run. The original
// directory stays untouched. A second source can never fill a gap.
export function initialize(dir: string, opts: Settings, source?: string) {
  const entries = source ? children(source) : [];
  if (source && (!entries.length || entries.length > opts.plan.length))
    throw Error("Invalid original roster");
  const old = source
    ? opts.plan.slice(0, entries.length).map((t, i) => {
        const name = entries.find(
          (n) => n === t.id + ".json" || n === t.id + ".partial",
        );
        if (!name)
          throw Error(
            "Original run must be an uninterrupted prefix of this suite",
          );
        const data = read(join(source, name)),
          run = basename(source);
        const result = validate(opts, t, run, name, data);
        if (result.timeout && i !== entries.length - 1)
          throw Error("Unexpected attempt after a stopped trial");
        return { t, name, data, run };
      })
    : [];
  mkdirSync(dir, { mode: 0o700 });
  for (const { t, name, data, run } of old) {
    const folder = join(slot(dir, t), run);
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    write(join(folder, name), data);
  }
  write(join(dir, "series.json"), binding(opts));
}
export function series(
  dir: string,
  opts: Settings,
  limit: number,
  launch?: (task: Scenario, cwd: string) => number | null,
) {
  const names = children(dir);
  if (!isDeepStrictEqual(read(join(dir, "series.json")), binding(opts)))
    throw Error("Suite, requested identity or connector changed");
  const done = names.length - 1;
  if (
    done > opts.plan.length ||
    !opts.plan.slice(0, done).every((t) => names.includes(t.id))
  )
    throw Error("Unexpected files or gap in series");
  const attempts = opts.plan.slice(0, done).map((t) => load(dir, opts, t));
  if (!Number.isSafeInteger(limit) || limit < 0)
    throw Error("Invalid case limit");
  if (launch)
    for (const t of opts.plan.slice(done, done + limit)) {
      // The exclusive directory is the reservation. Never reuse a started slot,
      // even when the launcher crashed before writing an observation.
      const cwd = join(dir, t.id);
      mkdirSync(cwd, { mode: 0o700 });
      const status = launch(t, cwd);
      const result = load(dir, opts, t);
      if (status !== (result.timeout ? 1 : 0))
        throw Error("Unexpected worker exit");
      attempts.push(result);
    }
  const deadlines = attempts.filter((r) => r.timeout).map((r) => r.attempt.id);
  if (attempts.length !== opts.plan.length)
    return {
      complete: false as const,
      finished: attempts.length,
      remaining: opts.plan.length - attempts.length,
      next: opts.plan[attempts.length].id,
      deadlines,
    };
  const { observations, ...summary } = assessSuite(
    opts.plan,
    1,
    attempts.map((r) => r.attempt),
  );
  return {
    complete: true as const,
    score: {
      version,
      kind: "unverified diagnostic",
      suiteDigest: suiteDigest(opts.plan),
      identity: opts.identity,
      execution: execution(opts),
      ...summary,
      deadlines,
      results: observations.map(({ id, attempt, report: r }) => ({
        id,
        attempt,
        steps: r.steps,
        ...(deadlines.includes(id) ? { deadline: true } : {}),
        verdict: r.verdict,
        failed: [
          ...Object.keys(r.checks).filter((k) => !r.checks[k]),
          ...(deadlines.includes(id)
            ? ["Trial deadline reached before a final report"]
            : []),
        ],
        critical: r.critical,
      })),
    },
  };
}
