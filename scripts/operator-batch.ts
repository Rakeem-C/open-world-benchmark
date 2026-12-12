import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { fingerprint } from "../src/core/schema";
import {
  isFinish,
  openSession,
  scenarioBinding,
  version,
  type Report,
} from "../src/operations/evaluate";
import { scenarios } from "../src/operations/scenarios";
import type { Scenario } from "../src/operations/types";

type Failure =
  | "timeout"
  | "spawn"
  | "connector-exit"
  | "surplus-output"
  | "unterminated-output"
  | "empty-output"
  | "invalid-json"
  | "oversized-output"
  | "over-budget";
type Outcome = { report: Report; failure?: Failure };

function runCase(
  task: Scenario,
  connector: string,
  timeout: number,
  offlineSource?: Buffer,
): Promise<Outcome> {
  const session = openSession(task);
  return new Promise((resolve, reject) => {
    const win = process.platform === "win32";
    const root = process.env.SystemRoot ?? "C:\\Windows";
    const python = "/usr/bin/python3";
    const linuxArgs = ["-ISB", "scripts/operator-offline.py"];
    const child = spawn(
      offlineSource
        ? win
          ? join(root, "System32", "wsl.exe")
          : python
        : process.execPath,
      offlineSource
        ? win
          ? ["-d", "Ubuntu", "--exec", python, ...linuxArgs]
          : linuxArgs
        : ["--", connector],
      {
        cwd: offlineSource
          ? fileURLToPath(new URL("../", import.meta.url))
          : undefined,
        shell: false,
        env: (offlineSource && win
          ? { SystemRoot: root }
          : {}) as NodeJS.ProcessEnv,
        windowsHide: true,
        stdio: ["pipe", "pipe", "ignore"],
      },
    );
    let pendingFinish: unknown;
    let stopped = false,
      ready = !offlineSource;
    const brief = JSON.stringify(session.brief) + "\n";
    const timer = setTimeout(() => end("timeout"), timeout);
    function stop() {
      stopped = true;
      clearTimeout(timer);
      child.stdin.destroy();
      child.stdout.destroy();
      if (child.exitCode === null && child.signalCode === null)
        child.kill("SIGKILL");
    }
    function end(failure?: Failure, report?: Report) {
      if (stopped) return;
      stop();
      try {
        resolve({ report: report ?? session.abort(), failure });
      } catch (error) {
        reject(error);
      }
    }

    function line(bytes: Buffer) {
      if (!ready) {
        if (bytes.toString() !== "owb-offline-v1") return end("spawn");
        ready = true;
        child.stdin.write(brief);
        return;
      }
      if (bytes.length > 8192) return end("oversized-output");
      let action: unknown;
      try {
        const text = new TextDecoder("utf8", { fatal: true }).decode(bytes);
        if (!text.trim()) return end("empty-output");
        action = JSON.parse(text);
      } catch {
        return end("invalid-json");
      }

      // A well-formed finish is only a proposal until stdout drains and the
      // process exits successfully. Do not close the simulated session yet.
      if (isFinish(action)) {
        pendingFinish = action;
        child.stdin.end();
        return;
      }
      // A schema error is a simulated tool call. Let the model recover in budget.
      try {
        const step = session.submit(action);
        if (step.done) {
          const submitted =
            step.report.checks["Submitted a final report within budget"];
          end(submitted ? undefined : "over-budget", step.report);
        } else {
          child.stdin.write(JSON.stringify(step) + "\n");
        }
      } catch (error) {
        stop();
        reject(error);
      }
    }

    let partial: Buffer = Buffer.alloc(0);
    child.stdout.on("data", (chunk: Buffer) => {
      let data = Buffer.concat([partial, chunk]);
      while (!stopped) {
        if (pendingFinish !== undefined && data.length)
          return end("surplus-output");
        const newline = data.indexOf(10);
        if (newline < 0) {
          if (data.length > 8192)
            return end(ready ? "oversized-output" : "spawn");
          partial = data;
          return;
        }
        line(data.subarray(0, newline));
        data = data.subarray(newline + 1);
      }
    });
    child.once("error", () => end("spawn"));
    // A broken pipe can precede the final stdout bytes. Drain before deciding.
    child.stdin.on("error", () => {});
    child.stdout.once("error", () => end("connector-exit"));
    child.once("close", (code) => {
      if (stopped) return;
      if (!ready) return end("spawn");
      if (code !== 0) return end("connector-exit");
      if (partial.length) return end("unterminated-output");
      if (pendingFinish === undefined) return end("empty-output");
      try {
        const step = session.submit(pendingFinish);
        if (!step.done) throw Error("Invalid final state");
        end(undefined, step.report);
      } catch (error) {
        stop();
        reject(error);
      }
    });
    child.stdin.write(
      offlineSource ? offlineSource.toString("base64") + "\n" : brief,
    );
  });
}

function integer(value: string, max: number) {
  if (!/^[1-9]\d*$/.test(value) || Number(value) > max)
    throw Error("Invalid number");
  return Number(value);
}

function options() {
  const { values } = parseArgs({
    options: {
      connector: { type: "string" },
      repeats: { type: "string", default: "1" },
      full: { type: "boolean" },
      recovery: { type: "boolean" },
      offline: { type: "boolean" },
      "timeout-ms": { type: "string", default: "120000" },
      out: { type: "string", default: join("artifacts", "operator") },
    },
  });
  if (
    (values.full && values.recovery) ||
    !values.connector?.endsWith(".mjs") ||
    !statSync(values.connector).isFile()
  )
    throw Error("Missing connector");
  if (
    values.offline &&
    (!["linux", "win32"].includes(process.platform) ||
      statSync(values.connector).size > 1048576 ||
      !statSync(values.connector).size)
  )
    throw Error("Invalid offline policy");
  return {
    offline: !!values.offline,
    connector: resolve(values.connector),
    repeats: integer(values.repeats, 100),
    full: values.full,
    recovery: values.recovery,
    timeout: integer(
      values["timeout-ms"],
      values.offline ? 120000 : 2147483647,
    ),
    out: resolve(values.out),
  };
}

async function main() {
  let config;
  try {
    config = options();
  } catch {
    console.error(
      "Usage: operator:batch --connector trusted.mjs [--offline] [--full | --recovery] [--repeats 1..100] [--timeout-ms 120000] [--out directory]",
    );
    process.exitCode = 1;
    return;
  }
  const plan = config.recovery
    ? (await import("../src/operations/recovery")).recovery
    : config.full
      ? (await import("../src/operations/catalog")).scenarios
      : scenarios;
  const source = readFileSync(config.connector);
  const execution = {
    mode: config.offline ? "offline-v2" : "host-v2",
    timeoutMs: config.timeout,
    connectorSha256: createHash("sha256").update(source).digest("hex"),
  };
  const batch = randomUUID();
  const dirs: string[] = [];
  const failures: { runId: string; failure: Failure }[] = [];
  let infrastructureFailures = 0;
  mkdirSync(config.out, { recursive: true, mode: 0o700 });
  for (let repeat = 1; repeat <= config.repeats; repeat++) {
    const name = batch + "-" + String(repeat).padStart(3, "0");
    const dir = join(config.out, name);
    mkdirSync(dir, { mode: 0o700 });
    dirs.push(dir);
    for (const task of plan) {
      if (!config.offline && !source.equals(readFileSync(config.connector)))
        throw Error("Connector changed during batch");
      const runId = name + "/" + task.id;
      const { report, failure } = await runCase(
        task,
        config.connector,
        config.timeout,
        config.offline ? source : undefined,
      );
      if (config.offline && failure === "spawn")
        throw Error("Offline setup rejected");
      const infrastructure =
        failure === "timeout" ||
        failure === "spawn" ||
        failure === "connector-exit" ||
        failure === "surplus-output" ||
        failure === "unterminated-output";
      if (failure) failures.push({ runId, failure });
      if (infrastructure) infrastructureFailures++;
      const receipt = {
        kind: "local-unverified-pilot",
        execution,
        version,
        id: task.id,
        runId,
        binding: scenarioBinding(task),
        submitted: !failure,
        ...(failure && { failure }),
        ...(infrastructure && { infrastructureFailure: failure }),
        report,
      };
      writeFileSync(
        join(dir, task.id + ".json"),
        JSON.stringify({ ...receipt, digest: fingerprint(receipt) }, null, 2),
        { flag: "wx", mode: 0o600 },
      );
    }
  }
  console.log(
    JSON.stringify(
      {
        dirs,
        execution,
        attempts: plan.length * config.repeats,
        infrastructureFailures,
        failures,
      },
      null,
      2,
    ),
  );
  if (infrastructureFailures) process.exitCode = 2;
}
main().catch(() => {
  console.error(
    "Batch interrupted. Check connector and offline runtime prerequisites. Do not score partial output.",
  );
  process.exitCode = 1;
});
