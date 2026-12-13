import { parseArgs } from "node:util";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runtimeIdentity } from "../src/operations/import-report";
import { initialize, series } from "../src/operations/series";
import { selectSuite, suiteOptions } from "./operator-suites";

try {
  const str = { type: "string" as const };
  const { values: v, tokens } = parseArgs({
    tokens: true,
    options: {
      directory: str,
      from: str,
      model: str,
      effort: str,
      executable: str,
      limit: str,
      "report-only": { type: "boolean" },
      ...suiteOptions,
    },
  });
  const plan = selectSuite(v);
  const limit = Number(v.limit ?? plan.length);
  if (
    !v.directory ||
    !v.model ||
    !v.effort ||
    v["queue-v1"] ||
    tokens.length !== Object.keys(v).length ||
    !["none", "minimal", "low", "medium", "high", "xhigh", "ultra"].includes(
      v.effort,
    ) ||
    (v["report-only"]
      ? v.executable || v.limit || v.from
      : !v.executable ||
        !isAbsolute(v.executable) ||
        !statSync(v.executable).isFile()) ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > plan.length
  )
    throw Error();
  const identity = runtimeIdentity.parse({
    provider: "openai",
    model: v.model,
    reasoningEffort: v.effort,
  });
  const runner = fileURLToPath(
    new URL("./operator-codex.mjs", import.meta.url),
  );
  const connectorSha256 = createHash("sha256")
    .update(readFileSync(runner, "utf8").replaceAll("\r\n", "\n"))
    .digest("hex");
  const opts = { plan, identity, connectorSha256 },
    dir = resolve(v.directory);
  if (!existsSync(dir) && !v["report-only"])
    initialize(dir, opts, v.from ? resolve(v.from) : undefined);
  else if (v.from) throw Error();
  const result = series(
    dir,
    opts,
    limit,
    v["report-only"]
      ? undefined
      : (task, cwd) => {
          console.error("Starting " + task.id);
          const child = spawnSync(
            process.execPath,
            [
              "--import",
              import.meta.resolve("tsx"),
              runner,
              ...(v.handoff ? ["--handoff"] : []),
              ...(v.shift ? ["--shift"] : []),
              ...(v.field ? ["--field"] : []),
              "--case",
              task.id,
              "--executable",
              v.executable!,
              "--model",
              identity.model,
              "--effort",
              identity.reasoningEffort,
            ],
            {
              cwd,
              windowsHide: true,
              encoding: "utf8",
              stdio: ["ignore", "ignore", "pipe"],
            },
          );
          if (child.stderr?.includes("Requested runtime identity unavailable"))
            console.error(
              "Requested runtime identity unavailable. No substitute was used.",
            );
          return child.status;
        },
  );
  if (result.complete) console.log(JSON.stringify(result.score, null, 2));
  else {
    console.error(
      "Verified " +
        result.finished +
        " cases, including " +
        result.deadlines.length +
        " timeouts. Next case " +
        result.next +
        ". No complete score yet.",
    );
    if (v["report-only"]) process.exitCode = 1;
  }
} catch {
  console.error(
    "Series stopped. Check the directory, original attempt, suite and requested runtime. Existing attempts are never replaced.",
  );
  process.exitCode = 1;
}
