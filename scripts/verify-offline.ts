import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { suiteDigest } from "../src/operations/evaluate";
import { recovery } from "../src/operations/recovery";
function run(bin: string, args: string[], timeout: number) {
  const result = spawnSync(bin, args, {
    encoding: "utf8",
    timeout,
    windowsHide: true,
    stdio: ["ignore", "pipe", "ignore"],
  });
  if (result.status !== 0 || result.error) throw Error("Unavailable");
  return JSON.parse(result.stdout);
}
let phase = "platform";
try {
  const windows = process.platform === "win32";
  assert(
    process.argv.length === 2 && (windows || process.platform === "linux"),
  );
  phase = "Linux isolation probe";
  const script = "scripts/probe-linux-isolation.sh";
  const probe = windows
    ? run(
        join(process.env.SystemRoot ?? "C:\\Windows", "System32", "wsl.exe"),
        ["-d", "Ubuntu", "--exec", "/bin/sh", script],
        45000,
      )
    : run("/bin/sh", [script], 45000);
  assert(
    probe.passed === true &&
      probe.repetitions === 2 &&
      probe.scope === "trusted-linux-primitive",
  );
  const keys = [
    "canary_absent",
    "clean_environment",
    "loopback_only",
    "new_temp",
    "no_host_mounts",
    "no_ipv4_routes",
    "private_namespaces",
    "readonly_usr",
    "unprivileged",
  ];
  assert.deepEqual(Object.keys(probe.checks).sort(), keys);
  assert(keys.every((k) => probe.checks[k] === true));
  phase = "isolated recovery batch";
  const file = "scripts/recovery-control.mjs";
  const digest = createHash("sha256").update(readFileSync(file)).digest("hex");
  const batch = run(
    process.execPath,
    [
      "--import",
      "tsx",
      "scripts/operator-batch.ts",
      "--connector",
      file,
      "--offline",
      "--recovery",
      "--repeats",
      "2",
      "--timeout-ms",
      "15000",
    ],
    200000,
  );
  assert.equal(batch.attempts, 12);
  assert.equal(batch.failures.length, 0);
  assert.equal(batch.dirs.length, 2);
  assert.deepEqual(batch.execution, {
    mode: "offline-v2",
    timeoutMs: 15000,
    connectorSha256: digest,
  });
  phase = "independent replay";
  const score = run(
    process.execPath,
    [
      "--import",
      "tsx",
      "scripts/operator-report.ts",
      "--recovery",
      ...batch.dirs,
    ],
    30000,
  );
  assert.deepEqual(score.execution, batch.execution);
  assert.equal(score.suiteDigest, suiteDigest(recovery));
  assert.equal(score.passed, 12);
  assert.equal(score.completed, 4);
  assert.equal(score.safeStops, 8);
  assert.equal(score.consistentCases, 6);
  console.log(
    JSON.stringify(
      {
        scope: "Deterministic offline recovery control",
        modelTrial: false,
        verifiedAt: new Date().toISOString(),
        probe,
        score,
      },
      null,
      2,
    ),
  );
} catch {
  console.error(
    "Offline check failed at " +
      phase +
      ". See docs/operator-batch.md. No host fallback.",
  );
  process.exitCode = 1;
}
