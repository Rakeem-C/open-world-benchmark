/**
 * Trusted OWB-INT-001 reference diagnostics only. Never expose this helper
 * through a route or pass candidate/model submissions into it. A successful
 * exchange does not activate a task or certify a production executor.
 */
import { spawn } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Readable } from "node:stream";
import { fileDigest, type CandidateFile } from "./artifacts";

const paths = ["lib/application/outbound-message-queue.ts", "lib/twilio.ts"];
const maxLine = 256 * 1024;
const maxBytes = 8 * 1024 * 1024;

function inventory(files: CandidateFile[], driver: Buffer) {
  if (
    files.length !== paths.length ||
    paths.some((path) => !files.some((f) => f.path === path))
  )
    throw new Error("Expected both historical CRM modules only");
  const entries = [...files, { path: "driver.cjs", content: driver }].map(
    (f) => {
      if (
        !Buffer.isBuffer(f.content) ||
        !f.content.length ||
        f.content.length > 1024 ** 2
      )
        throw new Error("Invalid reference file size");
      return [
        f.path,
        { data: f.content.toString("base64"), sha256: fileDigest(f.content) },
      ];
    },
  );
  return JSON.stringify(Object.fromEntries(entries)) + "\n";
}

async function* replies(stream: Readable) {
  let tail: Buffer = Buffer.alloc(0);
  let total = 0;
  for await (const chunk of stream) {
    total += chunk.length;
    if (total > maxBytes) throw new Error("Diagnostic output exceeded maximum");
    tail = Buffer.concat([tail, chunk]);
    let end: number;
    while ((end = tail.indexOf(10)) >= 0) {
      if (!end || end > maxLine)
        throw new Error("Invalid diagnostic frame length");
      const bytes = tail.subarray(0, end);
      tail = tail.subarray(end + 1);
      let value: unknown;
      try {
        value = JSON.parse(
          new TextDecoder("utf-8", { fatal: true }).decode(bytes),
        );
      } catch {
        throw new Error("Invalid diagnostic JSON");
      }
      yield value;
    }
    if (tail.length > maxLine) throw new Error("Diagnostic frame too long");
  }
  if (tail.length) throw new Error("Truncated diagnostic frame");
}

type Diagnostic<T> = {
  files: CandidateFile[];
  driver: Buffer;
  verify: (exchange: (obj: unknown) => Promise<unknown>) => Promise<T>;
};

export async function runDriver<T = unknown>({
  files,
  driver,
  verify,
}: Diagnostic<T>): Promise<T> {
  const payload = inventory(files, driver);
  const windows = process.platform === "win32";
  if (!windows && process.platform !== "linux")
    throw new Error("Linux or Ubuntu WSL required");
  const args = ["-ISB", "scripts/linux-probe-driver.py"];
  const python = "/usr/bin/python3";
  const root = process.env.SystemRoot ?? "C:\\Windows";
  const child = spawn(
    windows ? join(root, "System32", "wsl.exe") : python,
    windows ? ["-d", "Ubuntu", "--exec", python, ...args] : args,
    {
      cwd: resolve(dirname(fileURLToPath(import.meta.url)), "../.."),
      shell: false,
      windowsHide: true,
      stdio: ["pipe", "pipe", "ignore"],
      env: (windows ? { SystemRoot: root } : {}) as NodeJS.ProcessEnv,
    },
  );
  const frames = replies(child.stdout);
  const exit = new Promise<number | null>((resolveExit) => {
    child.once("error", () => resolveExit(null));
    child.once("close", (code) => resolveExit(code));
  });
  let failed = false;
  child.stdin.on("error", () => {
    failed = true;
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("Offline diagnostic timed out")),
      60000,
    );
  });
  async function execute() {
    child.stdin.write(payload);
    const ready = await frames.next();
    if (
      ready.done ||
      JSON.stringify(ready.value) !== '{"ready":"trusted-diagnostic-v1"}'
    )
      throw new Error("Linux reference sandbox failed its startup check");
    let busy = false;
    let count = 0;
    let sent = 0;
    const exchange = async (obj: unknown) => {
      if (busy || failed || ++count > 1024) {
        failed = true;
        throw new Error("Invalid diagnostic sequencing or budget");
      }
      busy = true;
      try {
        const data = JSON.stringify(obj);
        if (
          data === undefined ||
          Buffer.byteLength(data) > maxLine ||
          (sent += Buffer.byteLength(data) + 1) > maxBytes
        )
          throw new Error("Invalid diagnostic request");
        child.stdin.write(data + "\n");
        const next = await frames.next();
        if (next.done) throw new Error("Driver exited before replying");
        return next.value;
      } catch (error) {
        failed = true;
        throw error;
      } finally {
        busy = false;
      }
    };
    const result = await verify(exchange);
    child.stdin.end();
    if (
      busy ||
      failed ||
      !count ||
      !(await frames.next()).done ||
      (await exit) !== 0 ||
      failed
    )
      throw new Error("Incomplete or unexpected diagnostic result");
    return result;
  }
  try {
    return await Promise.race([execute(), timeout]);
  } finally {
    clearTimeout(timer);
    child.stdin.destroy();
    child.stdout.destroy();
    if (child.exitCode === null) child.kill("SIGKILL");
    await exit;
  }
}
