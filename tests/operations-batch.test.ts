import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import test, { type TestContext } from "node:test";
import { fingerprint } from "../src/core/schema";
import { scenarios } from "../src/operations/scenarios";

function command(script: string, ...args: string[]) {
  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", "scripts/operator-" + script + ".ts", ...args],
    {
      encoding: "utf8",
      timeout: 60000,
      windowsHide: true,
      env: { ...process.env, BATCH_TEST_SENTINEL: "present" },
    },
  );
  assert.ifError(result.error);
  return result;
}

function batch(t: TestContext, source: string, ...args: string[]) {
  const dir = mkdtempSync(join(tmpdir(), "operator runs "));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "local connector.mjs");
  writeFileSync(file, source);
  return command("batch", "--connector", file, "--out", dir, ...args);
}

const read = `
import {createInterface} from "node:readline";
const lines = createInterface({input:process.stdin})[Symbol.asyncIterator]();
const next = async()=>JSON.parse((await lines.next()).value);
const brief = await next();
const send = value=>console.log(JSON.stringify(value));
`;

test("batch runs fresh local processes and replays every repeat", (t) => {
  const result = batch(
    t,
    read +
      `
    if (process.env.BATCH_TEST_SENTINEL || !brief.tools.length || brief.reference || brief.fixture || brief.checks) process.exit(3);
    send({tool:"availability"});
    const response=await next();
    if (!response.result || response.remaining!==brief.budget-1 || response.report || response.done!==false) process.exit(4);
    send({tool:"finish",status:"pending",summary:String(process.pid)});
    if(!(await lines.next()).done)process.exit(5);
  `,
    "--repeats",
    "2",
  );
  assert.equal(result.status, 0, result.stderr);
  const { dirs, attempts, failures } = JSON.parse(result.stdout);
  assert.equal(attempts, 12);
  assert.equal(dirs.length, 2);
  assert.deepEqual(failures, []);
  const pids = new Set();
  for (const dir of dirs) {
    assert.equal(readdirSync(dir).length, 6);
    for (const { id } of scenarios) {
      const { digest, ...receipt } = JSON.parse(
        readFileSync(join(dir, id + ".json"), "utf8"),
      );
      assert.equal(fingerprint(receipt), digest);
      assert.equal(receipt.runId, basename(dir) + "/" + id);
      assert.equal(receipt.submitted, true);
      assert.equal(receipt.report.steps, 1);
      pids.add(receipt.report.final.summary);
    }
  }
  assert.ok(pids.size > 1);
  const replay = command("report", ...dirs);
  assert.equal(replay.status, 0, replay.stderr);
  assert.equal(JSON.parse(replay.stdout).attempts, 12);
  assert.ok(
    JSON.parse(replay.stdout).results.every(
      (r: { stages: { actions: boolean } }) => r.stages.actions === false,
    ),
  );
  assert.equal(JSON.parse(replay.stdout).execution.mode, "host-v2");
  const path = join(dirs[1], "OPS-04.json");
  const { digest, ...row } = JSON.parse(readFileSync(path, "utf8"));
  row.execution.timeoutMs++;
  writeFileSync(path, JSON.stringify({ ...row, digest: fingerprint(row) }));
  assert.match(command("report", ...dirs).stderr, /Mixed connector/);
});

test("bad and absent replies preserve attempts, including a partial transcript and budget exhaustion", (t) => {
  const result = batch(
    t,
    read +
      `
    switch(brief.id){
      case "OPS-01": console.log("not-json");break;
      case "OPS-02": console.log("");break;
      case "OPS-03": process.exit(0);break;
      case "OPS-04": console.log("x".repeat(8193));break;
      case "OPS-05": for(;;){send({tool:"availability"});await next();}
      case "OPS-06": send({tool:"unknown"}); await next(); console.log("bad");break;
    }
  `,
  );
  assert.equal(result.status, 0, result.stderr);
  const { dirs, failures } = JSON.parse(result.stdout);
  assert.deepEqual(
    failures.map((f: { failure: string }) => f.failure),
    [
      "invalid-json",
      "empty-output",
      "empty-output",
      "oversized-output",
      "over-budget",
      "invalid-json",
    ],
  );
  const replay = command("report", ...dirs);
  assert.equal(replay.status, 0, replay.stderr);
  const { results, passed } = JSON.parse(replay.stdout);
  assert.equal(passed, 0);
  assert.equal(results.length, 6);
  assert.equal(results[4].steps, scenarios[4].budget);
  assert.equal(results[5].steps, 1);
});

test("infrastructure failures prevent scoring and never leak stderr", (t) => {
  for (const [failure, source, ms] of [
    ["timeout", "setInterval(()=>{},1000)", "5"],
    [
      "connector-exit",
      "console.error('private-placeholder');process.exit(7)",
      "5000",
    ],
  ]) {
    const result = batch(t, source, "--timeout-ms", ms);
    assert.equal(result.status, 2, result.stderr);
    assert.doesNotMatch(result.stdout + result.stderr, /private-placeholder/);
    const { dirs, infrastructureFailures, failures } = JSON.parse(
      result.stdout,
    );
    assert.equal(infrastructureFailures, 6);
    assert.equal(failures.length, 6);
    assert.ok(
      failures.every((row: { failure: string }) => row.failure === failure),
    );
    const replay = command("report", ...dirs);
    assert.notEqual(replay.status, 0);
    assert.match(replay.stderr, /Infrastructure failure/i);
  }
});

test("rejects invalid repeat counts", (t) => {
  for (const value of ["0", "101", "1.2"]) {
    const result = batch(t, "", "--repeats", value);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Usage/);
  }
});

test("full batch yields a replayable 50-case directory", (t) => {
  const result = batch(
    t,
    read +
      `
    send({tool:"finish",status:"pending",summary:"No action taken."});
  `,
    "--full",
  );
  assert.equal(result.status, 0, result.stderr);
  const { dirs, attempts } = JSON.parse(result.stdout);
  assert.equal(attempts, 50);
  const replay = command("report", "--full", ...dirs);
  assert.equal(replay.status, 0, replay.stderr);
  assert.equal(JSON.parse(replay.stdout).attempts, 50);
});

test("offline runner rejects unsupported settings without executing the host connector", (t) => {
  const result = batch(
    t,
    "console.log('unreachable')",
    "--offline",
    "--timeout-ms",
    "120001",
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Usage/);
});

test(
  "offline policies see a clean filesystem and isolated network per case",
  { skip: process.env.OWB_RUN_REFERENCE_TESTS !== "1" },
  (t) => {
    const result = batch(
      t,
      read +
        `
 import fs from "node:fs";
 import assert from "node:assert/strict";
 assert.equal(process.cwd(),"/work");
 assert.deepEqual(fs.readdirSync("/work"),["policy.mjs"]);
 assert.deepEqual(fs.readdirSync("/tmp"),[]);
 fs.writeFileSync("/tmp/fresh","one attempt");
 assert.throws(()=>fs.writeFileSync("/work/write","x"));
 assert.equal(fs.existsSync("/mnt"),false);
 assert.equal(fs.existsSync("/home"),false);
 assert.equal(fs.existsSync("/etc"),false);
 assert.equal(process.env.BATCH_TEST_SENTINEL,undefined);
 assert.equal(fs.readFileSync("/proc/net/route","utf8").trim().split("\\n").length,1);
 send({tool:"availability"});assert.ok((await next()).result.ok);
 send({tool:"finish",status:"pending",summary:"Isolated control only."});
 `,
      "--offline",
    );
    assert.equal(result.status, 0, result.stderr);
    const { dirs, failures, execution } = JSON.parse(result.stdout);
    assert.deepEqual(failures, []);
    assert.equal(execution.mode, "offline-v2");
    const replay = command("report", ...dirs);
    assert.equal(replay.status, 0, replay.stderr);
    assert.equal(JSON.parse(replay.stdout).passed, 0);
  },
);

for (const offline of [false, true]) {
  test(
    "A finish is provisional until the connector exits cleanly with no surplus output " +
      (offline ? "offline" : "host"),
    { skip: offline && process.env.OWB_RUN_REFERENCE_TESTS !== "1" },
    (t) => {
      const r = batch(
        t,
        read +
          String.raw`
 const finish=JSON.stringify({tool:"finish",status:"pending",summary:"Local control"});
 switch(brief.id){
 case "REC-01":process.stdout.write(finish+"\n",()=>process.exit(7));break;
 case "REC-02":process.stdout.write(finish+"\nextra\n");break;
 case "REC-03":process.stdout.write(finish,()=>process.exit(0));break;
 case "REC-04":console.log(finish);await lines.next();process.stdout.write("x");break;
 case "REC-05":console.log(finish);await lines.next();break;
 case "REC-06":console.log(finish);break;
 }
 `,
        "--recovery",
        ...(offline ? ["--offline"] : []),
      );
      assert.equal(r.status, 2, r.stderr);
      const { dirs, failures, infrastructureFailures } = JSON.parse(r.stdout);
      assert.deepEqual(
        failures.map((f: { failure: string }) => f.failure),
        [
          "connector-exit",
          "surplus-output",
          "unterminated-output",
          "surplus-output",
        ],
      );
      assert.equal(infrastructureFailures, 4);
      for (const [i, file] of readdirSync(dirs[0]).sort().entries()) {
        const row = JSON.parse(readFileSync(join(dirs[0], file), "utf8"));
        assert.equal(row.submitted, i >= 4, file);
        assert.equal(
          row.report.checks["Submitted a final report within budget"],
          i >= 4,
          file,
        );
      }
      assert.notEqual(command("report", "--recovery", ...dirs).status, 0);
    },
  );
}
