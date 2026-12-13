import {
  availableCases as cases,
  selectSuite,
  suiteOptions,
} from "./operator-suites.ts";
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmdirSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { fingerprint } from "../src/core/schema.ts";
import {
  openSession,
  modelDeadline,
  replay,
  scenarioBinding,
  version,
} from "../src/operations/evaluate.ts";

const execution = {
  mode: "codex-v1",
  timeoutMs: 0,
  connectorSha256: createHash("sha256")
    .update(
      readFileSync(new URL(import.meta.url), "utf8").replaceAll("\r\n", "\n"),
    )
    .digest("hex"),
};
class TrialError extends Error {}
function options() {
  const str = { type: "string" },
    bool = { type: "boolean" };
  const { values, tokens } = parseArgs({
    options: {
      model: str,
      effort: str,
      executable: str,
      case: str,
      starter: bool,
      ...suiteOptions,
    },
    tokens: true,
  });
  if (
    tokens.length !== Object.keys(values).length ||
    [
      values.field || values.handoff || values.shift ? undefined : values.case,
      values.starter,
      ...Object.keys(suiteOptions).map((k) => values[k]),
    ].filter((x) => x !== undefined).length > 1 ||
    values.case === "" ||
    !isAbsolute(values.executable ?? "") ||
    !/^[a-zA-Z0-9._:-]{1,100}$/.test(values.model ?? "") ||
    !["none", "minimal", "low", "medium", "high", "xhigh", "ultra"].includes(
      values.effort,
    )
  )
    throw new Error();
  const plan =
    values.starter || Object.keys(suiteOptions).some((k) => values[k])
      ? selectSuite(values).filter(
          (task) => !values.case || task.id === values.case,
        )
      : cases.filter((s) => s.id === (values.case ?? "OPS-01"));
  if (!plan.length) throw new Error();
  return { ...values, plan };
}

async function trial(task, { model, effort, executable }, cwd, log) {
  const config = {
    model_reasoning_effort: effort,
    web_search: "disabled",
    "features.shell_tool": false,
    "features.apps": false,
    "features.multi_agent": false,
    "features.memories": false,
    "features.plugins": false,
    "features.js_repl": false,
    "features.apply_patch_freeform": false,
  };
  const settings = {
    model: model,
    cwd,
    approvalPolicy: "never",
    sandbox: "read-only",
    ephemeral: true,
    config,
    environments: [],
    baseInstructions:
      "You operate a fictional CRM. Only use crm_action. Never use files, shell, the internet, or any other tools. The user provides the entire request. Act independently and make one tool call at a time. Use crm_action to finish. Then respond only with DONE.",
    dynamicTools: [
      {
        type: "function",
        name: "crm_action",
        description:
          "Submit one simulated CRM action or finish. Supply a JSON string containing the flat object specified in your brief.",
        inputSchema: {
          type: "object",
          properties: { action: { type: "string" } },
          required: ["action"],
          additionalProperties: false,
        },
      },
    ],
  };
  const session = openSession(task);
  // The untrusted payload never leaves this handler. Only the failure class
  // and step go to the caller. Receipts still contain the invalid sentinel.
  const rejections = [];
  const env = {};
  for (const k of [
    "PATH",
    "HOME",
    "USERPROFILE",
    "APPDATA",
    "LOCALAPPDATA",
    "SystemRoot",
    "TEMP",
    "TMP",
    "CODEX_HOME",
  ])
    if (process.env[k]) env[k] = process.env[k];
  const child = spawn(executable, ["app-server", "--stdio"], {
    cwd,
    env,
    stdio: ["pipe", "pipe", "ignore"],
    windowsHide: true,
  });
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  let timer;
  try {
    return await new Promise((resolve, reject) => {
      let stopped = false;
      const fail = (message = "Trial protocol failed") => {
        if (stopped) return;
        stopped = true;
        if (
          phase >= 3 &&
          (log.saved ||
            message === "Trial timeout" ||
            message === "Server exited" ||
            message === "Incomplete turn")
        ) {
          try {
            log.save(
              identity,
              session.observedEvents(),
              report,
              message === "Trial timeout" ? "timeout" : "interrupted",
            );
          } catch {
            message = "Checkpoint write failed";
          }
        }
        reject(new TrialError(message));
      };
      const send = (m) => child.stdin.write(JSON.stringify(m) + "\n");
      let phase = 1,
        identity,
        threadId,
        turnId,
        report,
        bytes = 0;
      child.once("error", () => fail("Executable unavailable"));
      child.once("exit", () => fail("Server exited"));
      child.stdin.on("error", () => fail());
      child.stdout.on("error", () => fail());
      lines.on("error", () => fail());
      child.stdout.on("data", (data) => {
        if ((bytes += data.length) > 8388608) fail();
      });
      timer = setTimeout(() => fail("Server startup timeout"), 30000);
      function handle(m) {
        const p = m.params ?? {};
        if (["model/rerouted", "model/changed"].includes(m.method))
          return fail("Model rerouted");
        if (!m.method) {
          if (m.id !== phase || m.error || !m.result)
            return fail("Server request failed");
          const r = m.result;
          if (phase === 1) {
            phase = 2;
            send({ method: "initialized" });
            return send({ id: 2, method: "thread/start", params: settings });
          }
          if (phase === 2) {
            identity = {
              provider: r.modelProvider,
              model: r.model,
              reasoningEffort: r.reasoningEffort,
            };
            if (
              identity.provider !== "openai" ||
              identity.model !== model ||
              identity.reasoningEffort !== effort
            )
              return fail("Requested runtime identity unavailable");
            if (
              r.sandbox?.type !== "readOnly" ||
              r.sandbox.networkAccess !== false ||
              r.approvalPolicy !== "never"
            )
              return fail("Required sandbox unavailable");
            threadId = r.thread.id;
            if (!threadId || typeof threadId !== "string") return fail();
            phase = 3;
            clearTimeout(timer);
            timer = setTimeout(
              () => fail("Trial timeout"),
              execution.timeoutMs,
            );
            return send({
              id: 3,
              method: "turn/start",
              params: {
                threadId,
                environments: [],
                input: [
                  {
                    type: "text",
                    text: JSON.stringify(session.brief),
                    text_elements: [],
                  },
                ],
              },
            });
          }
          if (phase !== 3 || !r.turn?.id || (turnId && turnId !== r.turn.id))
            return fail();
          turnId = r.turn.id;
          phase = 4;
          return;
        }
        if (m.id != null) {
          if (
            phase < 3 ||
            m.method !== "item/tool/call" ||
            p.threadId !== threadId ||
            p.tool !== "crm_action" ||
            p.namespace != null ||
            report ||
            !p.turnId ||
            (turnId && p.turnId !== turnId)
          )
            return fail("Unexpected tool request");
          turnId = p.turnId;
          let action = null;
          try {
            if (
              typeof p.arguments?.action === "string" &&
              Buffer.byteLength(p.arguments.action) <= 8192
            )
              action = JSON.parse(p.arguments.action);
          } catch {
            /* Invalid calls still consume budget. */
          }
          const out = session.submit(action);
          if (out.done) report = out.report;
          else if (out.result.code === "invalid_action") {
            const reason =
              action?.tool === "finish"
                ? action.summary &&
                  typeof action.summary === "object" &&
                  !Array.isArray(action.summary)
                  ? "finish-summary-object"
                  : "finish-schema"
                : action && typeof action === "object"
                  ? "tool-schema"
                  : "invalid-json-or-type";
            rejections.push({ step: session.observedEvents().length, reason });
          }
          // Persist the sanitized simulator record before acknowledging the call.
          try {
            log.save(identity, session.observedEvents(), report, "open");
          } catch {
            return fail("Checkpoint write failed");
          }
          return send({
            id: m.id,
            result: {
              success: true,
              contentItems: [
                {
                  type: "inputText",
                  text: JSON.stringify(out.done ? { done: true } : out),
                },
              ],
            },
          });
        }
        if (m.method === "item/started" || m.method === "item/completed") {
          if (
            !threadId ||
            p.threadId !== threadId ||
            ![
              "userMessage",
              "reasoning",
              "agentMessage",
              "dynamicToolCall",
            ].includes(p.item.type) ||
            (p.item.type === "dynamicToolCall" && p.item.tool !== "crm_action")
          )
            return fail("Unexpected tool event");
        }
        if (m.method === "turn/completed") {
          if (
            phase !== 4 ||
            p.threadId !== threadId ||
            p.turn.id !== turnId ||
            p.turn.status !== "completed" ||
            p.turn.error
          )
            return fail("Incomplete turn");
          stopped = true;
          resolve({ identity, report: report ?? session.abort(), rejections });
        }
      }

      lines.on("line", (line) => {
        if (stopped) return;
        try {
          handle(JSON.parse(line));
        } catch {
          fail("Invalid server message");
        }
      });
      send({
        id: 1,
        method: "initialize",
        params: {
          clientInfo: {
            name: "owb_operator",
            title: "CRM evaluation",
            version: "0.1.0",
          },
          capabilities: { experimentalApi: true },
        },
      });
    });
  } finally {
    clearTimeout(timer);
    lines.close();
    child.stdin.destroy();
    child.kill("SIGKILL");
  }
}

async function run(opts) {
  const uuid = randomUUID(),
    dir = join("artifacts", "operator", uuid);
  const results = [];
  let identity;
  for (const task of opts.plan) {
    const cwd = mkdtempSync(join(tmpdir(), "owb-trial-"));
    const file = join(dir, task.id + ".partial");
    const log = {
      saved: false,
      save(identity, events, report, status) {
        const data = {
          kind: "unscored-checkpoint-v1",
          version,
          id: task.id,
          runId: uuid + "/" + task.id,
          binding: scenarioBinding(task),
          execution,
          identity,
          status,
          events,
          finish: report?.checks["Submitted a final report within budget"]
            ? report.final
            : null,
        };
        mkdirSync(dir, { recursive: true, mode: 0o700 });
        const tmp = file + "." + randomUUID() + ".tmp";
        writeFileSync(
          tmp,
          JSON.stringify({ ...data, digest: fingerprint(data) }),
          { flag: "wx", mode: 0o600, flush: true },
        );
        renameSync(tmp, file);
        this.saved = true;
      },
    };
    let result;
    try {
      result = await trial(task, opts, cwd, log);
    } catch (error) {
      if (log.saved) console.error("Unscored checkpoint " + file);
      throw error;
    } finally {
      try {
        rmdirSync(cwd);
      } catch {
        /* Never recursively remove server files. */
      }
    }
    identity = result.identity;
    const { report } = result;
    const submitted = report.checks["Submitted a final report within budget"];
    if (
      fingerprint(
        replay(
          task,
          report.events.map((e) => e.action),
          report.final,
          submitted,
        ),
      ) !== fingerprint(report)
    )
      throw new TrialError("Trial replay mismatch");
    const receipt = {
      kind: "local-unverified-pilot",
      version,
      id: task.id,
      runId: uuid + "/" + task.id,
      binding: scenarioBinding(task),
      submitted,
      report,
      identity,
      execution,
    };
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    writeFileSync(
      join(dir, task.id + ".json"),
      JSON.stringify({ ...receipt, digest: fingerprint(receipt) }),
      { flag: "wx", mode: 0o600, flush: true },
    );
    if (log.saved) unlinkSync(file);
    results.push({
      id: task.id,
      verdict: report.verdict,
      steps: report.steps,
      rejections: result.rejections,
    });
  }
  console.log(JSON.stringify({ dir, identity, execution, results }));
}
let opts;
try {
  opts = options();
  execution.timeoutMs = modelDeadline(opts.plan);
  await run(opts);
} catch (error) {
  console.error(
    !opts
      ? "Usage: --executable ABSOLUTE_PATH --model ID --effort LEVEL [--field [--case FLD-01] | --shift [--case SHF-01] | --handoff [--case OPS-01] | --case OPS-01 | --starter | --full | --recovery | --dispatch]"
      : error instanceof TrialError
        ? error.message
        : "Trial failed",
  );
  process.exitCode = 1;
}
