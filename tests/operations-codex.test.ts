import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

const server = `
import {createInterface} from "node:readline";
import assert from "node:assert/strict";
const mode=process.argv[2];
const send=m=>console.log(JSON.stringify(m));
const threadId="private-sentinel",turnId="turn";
console.error(threadId);
assert(!process.env.OWB_SENTINEL);
for await(const line of createInterface({input:process.stdin})){
const {id,method,params:p,result}=JSON.parse(line);
if(method==="initialize")send({id,result:{}});
if(method==="thread/start"){
assert(p.ephemeral && p.environments.length===0 && p.config.model_reasoning_effort==="medium");
assert.deepEqual(p.dynamicTools.map(t=>t.name),["crm_action"]);
send({id,result:{modelProvider:mode==="provider"?"other":"openai",model:mode==="model"?"other":"mock",reasoningEffort:mode==="effort"?"low":"medium",thread:{id:threadId},sandbox:{type:"readOnly",networkAccess:mode==="network"},approvalPolicy:"never"}});
}
if(method==="turn/start"){
assert(!p.environments.length&&p.threadId===threadId);
send({id,result:{turn:{id:turnId}}});
if(mode==="no-action")continue;
if(mode==="reroute")send({method:"model/rerouted"});
if(mode==="shape") {
 const brief=JSON.parse(p.input[0].text);
 assert.equal(brief.id,"FLD-01");
 assert.match(brief.finish.summary,/serialize it as text/);
}
const action=mode==="shape"?JSON.stringify({tool:"finish",status:"completed",summary:{internal:"private-sentinel"}}):"{}";
send({id:7,method:"item/tool/call",params:{threadId,turnId,tool:mode==="tool"?"other":"crm_action",arguments:{action}}});
}
if(id===7){
assert(result.success&&!result.contentItems[0].text.includes("verdict"));
if(mode==="deadline")continue;
if(mode==="exit")process.exit(1);
if(mode==="submit"||mode==="unfinished"){
const action=JSON.stringify({tool:"finish",status:"pending",summary:"Model-generated text"});
send({id:8,method:"item/tool/call",params:{threadId,turnId,tool:"crm_action",arguments:{action}}});
continue;
}
}
if(id===8&&mode==="unfinished")continue;
if(id===7||id===8){
if(id===8)assert.deepEqual(JSON.parse(result.contentItems[0].text),{done:true});
send({method:"turn/completed",params:{threadId,turn:{id:turnId,status:"completed"}}});
}
}
`;
test("Codex trials pin identity and replay a starter roster using offline subprocesses", () => {
  const cwd = mkdtempSync(join(tmpdir(), "owb-codex-"));
  try {
    const stub = join(cwd, "stub.mjs"),
      hook = join(cwd, "hook.mjs");
    writeFileSync(stub, server);
    writeFileSync(
      hook,
      `
import child from "node:child_process";
import {syncBuiltinESMExports} from "node:module";
const spawn=child.spawn;
const timeout=globalThis.setTimeout;
globalThis.setTimeout=(f,d,...args)=>timeout(f,d===180000?500:d,...args);
child.spawn=(exe,args,opts)=>{
if(exe!==process.execPath||args.join(" ")!=="app-server --stdio")throw Error();
return spawn(exe,[${JSON.stringify(stub)},process.env.OWB_MODE],opts);
};
syncBuiltinESMExports();
`,
    );
    const loader = ["--import", import.meta.resolve("tsx")];
    function invoke(mode: string, ...args: string[]) {
      const run = spawnSync(
        process.execPath,
        [
          ...loader,
          "--import",
          pathToFileURL(hook).href,
          resolve("scripts/operator-codex.mjs"),
          "--model",
          "mock",
          "--effort",
          "medium",
          "--executable",
          process.execPath,
          ...args,
        ],
        {
          cwd,
          encoding: "utf8",
          env: {
            ...process.env,
            OWB_MODE: mode,
            OWB_SENTINEL: "private-sentinel",
          },
          timeout: 45000,
        },
      );
      assert.doesNotMatch(run.stdout + run.stderr, /private-sentinel/);
      return run;
    }
    for (const mode of [
      "model",
      "provider",
      "effort",
      "network",
      "reroute",
      "tool",
    ]) {
      const r = invoke(mode);
      assert.equal(r.status, 1);
      assert.match(
        r.stderr,
        /identity unavailable|sandbox unavailable|rerouted|Unexpected tool request/,
      );
    }
    assert.equal(invoke("ok", "--starter", "--full").status, 1);
    assert(!existsSync(join(cwd, "artifacts")));
    for (const mode of ["deadline", "exit", "unfinished", "no-action"]) {
      const failed = invoke(mode);
      assert.equal(failed.status, 1, failed.stderr);
      const file = /Unscored checkpoint (.+\.partial)/.exec(failed.stderr)?.[1];
      assert(file, failed.stderr);
      const raw = readFileSync(join(cwd, file), "utf8");
      assert.doesNotMatch(raw, /private-sentinel/);
      const inspected = spawnSync(
        process.execPath,
        [...loader, resolve("scripts/operator-inspect.ts"), file],
        { cwd, encoding: "utf8" },
      );
      assert.equal(inspected.status, 0, inspected.stderr);
      assert.doesNotMatch(
        inspected.stdout,
        /private-sentinel|Model-generated text/,
      );
      const row = JSON.parse(inspected.stdout);
      assert.equal(row.steps, mode === "no-action" ? 0 : 1);
      assert.equal(row.status, mode === "exit" ? "interrupted" : "timeout");
      assert.equal(row.finishRecorded, mode === "unfinished");
      assert(!("verdict" in row));
    }
    for (const [id, limit] of [
      ["DSK-01", 420000],
      ["REG-07", 600000],
    ] as const) {
      const route = invoke("submit", "--case", id);
      assert.equal(route.status, 0, route.stderr);
      const out = JSON.parse(route.stdout);
      assert.equal(out.results[0].id, id);
      assert.equal(out.execution.timeoutMs, limit);
      assert.doesNotMatch(route.stdout + route.stderr, /Model-generated text/);
    }
    const shape = invoke("shape", "--field", "--case", "FLD-01");
    assert.equal(shape.status, 0, shape.stderr);
    const trace = JSON.parse(shape.stdout);
    assert.equal(trace.execution.timeoutMs, 420000);
    assert.deepEqual(trace.results[0].rejections, [
      { step: 1, reason: "finish-summary-object" },
    ]);
    const saved = readFileSync(join(cwd, trace.dir, "FLD-01.json"), "utf8");
    assert.doesNotMatch(saved, /private-sentinel/);
    assert.deepEqual(JSON.parse(saved).report.events[0].action, {
      tool: "invalid",
    });
    assert.equal(invoke("ok", "--field", "--case", "SHF-01").status, 1);
    const strict = invoke("submit", "--handoff", "--case", "OPS-02");
    assert.equal(strict.status, 0, strict.stderr);
    const record = JSON.parse(
      readFileSync(
        join(cwd, JSON.parse(strict.stdout).dir, "OPS-02.json"),
        "utf8",
      ),
    );
    assert.equal(
      record.report.checks["Report identifies the case and its outcome"],
      false,
    );
    assert.equal(invoke("ok", "--handoff", "--case", "").status, 1);
    const interrupted = invoke("deadline", "--handoff", "--case", "JDG-02");
    const partial = /Unscored checkpoint (.+\.partial)/.exec(
      interrupted.stderr,
    )?.[1];
    assert(partial);
    const info = spawnSync(
      process.execPath,
      [...loader, resolve("scripts/operator-inspect.ts"), partial],
      { cwd, encoding: "utf8" },
    );
    assert.equal(info.status, 0, info.stderr);
    assert.equal(JSON.parse(info.stdout).status, "timeout");
    const seriesHook = join(cwd, "series-hook.mjs");
    writeFileSync(
      seriesHook,
      `
      import child from "node:child_process";
      import {syncBuiltinESMExports} from "node:module";
      const native=child.spawnSync;
      child.spawnSync=(exe,args,opts)=>{
        if(!args.some(arg=>arg.endsWith("operator-codex.mjs"))) throw Error();
        return native(exe,[...args.slice(0,2),"--import",${JSON.stringify(pathToFileURL(hook).href)},...args.slice(2)],opts);
      };
      syncBuiltinESMExports();
    `,
    );
    for (const [flag, next] of [
      ["--handoff", "OPS-02"],
      ["--field", "FLD-02"],
      ["--shift", "SHF-02"],
    ]) {
      const series = spawnSync(
        process.execPath,
        [
          ...loader,
          "--import",
          pathToFileURL(seriesHook).href,
          resolve("scripts/operator-series.ts"),
          flag,
          "--directory",
          "strict-run" + flag,
          "--limit",
          "1",
          "--model",
          "mock",
          "--effort",
          "medium",
          "--executable",
          process.execPath,
        ],
        {
          cwd,
          encoding: "utf8",
          env: {
            ...process.env,

            OWB_MODE: "submit",
          },
          timeout: 45000,
        },
      );
      assert.equal(series.status, 0, series.stderr);
      assert.match(
        series.stderr,
        new RegExp("Verified 1 cases.*Next case " + next),
      );
    }
    const one = invoke("ok");
    assert.equal(one.status, 0, one.stderr);
    const { dir, results } = JSON.parse(one.stdout);
    assert.equal(results.length, 1);
    const raw = readFileSync(join(cwd, dir, "OPS-01.json"), "utf8");
    assert.doesNotMatch(raw, /private-sentinel/);
    const receipt = JSON.parse(raw);
    assert.deepEqual(receipt.identity, {
      provider: "openai",
      model: "mock",
      reasoningEffort: "medium",
    });
    assert.equal(receipt.report.events.length, 1);
    assert.equal(receipt.submitted, false);
    const suite = invoke("submit", "--starter");
    assert.equal(suite.status, 0, suite.stderr);
    assert.doesNotMatch(suite.stdout + suite.stderr, /Model-generated text/);
    const first = join(cwd, JSON.parse(suite.stdout).dir, "OPS-01.json");
    assert.equal(JSON.parse(readFileSync(first, "utf8")).submitted, true);
    const report = spawnSync(
      process.execPath,
      [
        ...loader,
        resolve("scripts/operator-report.ts"),
        join(cwd, JSON.parse(suite.stdout).dir),
      ],
      { encoding: "utf8" },
    );
    assert.equal(report.status, 0, report.stderr);
    assert.equal(JSON.parse(report.stdout).results.length, 6);
    writeFileSync(
      join(cwd, JSON.parse(suite.stdout).dir, "OPS-01.partial"),
      "{}",
    );
    const mixed = spawnSync(
      process.execPath,
      [
        ...loader,
        resolve("scripts/operator-report.ts"),
        join(cwd, JSON.parse(suite.stdout).dir),
      ],
      { encoding: "utf8" },
    );
    assert.equal(mixed.status, 1);
    assert.match(mixed.stderr, /Unscored checkpoint/);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
