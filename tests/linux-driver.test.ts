import { test } from "node:test";
import assert from "node:assert/strict";
import { runDriver } from "../src/runner/linux-driver";

const files = [
  {
    path: "lib/application/outbound-message-queue.ts",
    content: Buffer.from("const n: number = 1;"),
  },
  { path: "lib/twilio.ts", content: Buffer.from("const n: number = 2;") },
];
const driver = Buffer.from(String.raw`
const fs = require("node:fs"), { stripTypeScriptTypes } = require("node:module");
const reply = x => process.stdout.write(JSON.stringify(x)+"\n");
let writes = 0;
for (const path of ["/work/lib/twilio.ts", "/work/other", "/usr/bin/extra"]) {
  try {fs.writeFileSync(path,"failed"); writes++} catch(e) {if (e.code!=="EROFS") throw e}
}
const marker = "/tmp/fixture";
const fresh = !fs.existsSync(marker);
fs.writeFileSync(marker,"fixture");
const normalized = stripTypeScriptTypes(fs.readFileSync("/work/lib/twilio.ts","utf8"));
require("node:readline").createInterface({input:process.stdin}).on("line",line=>{
  const request=JSON.parse(line);
  if(request.op==="end") {reply({done:true}); return}
  reply({fresh,writes,normalized:normalized.includes("= 2"),keys:Object.keys(process.env).filter(k=>k!=="PWD"),echo:request.i});
});
`);
const verify = async (exchange: (m: unknown) => Promise<unknown>) => {
  for (let i = 0; i < 3; i++) {
    assert.deepEqual(await exchange({ op: "check", i }), {
      fresh: true,
      writes: 0,
      normalized: true,
      keys: [],
      echo: i,
    });
  }
  return exchange({ op: "end" });
};
test("the reference driver accepts only two bounded historical modules", async () => {
  const common = { driver, verify };
  await assert.rejects(runDriver({ ...common, files: [] }), /both historical/);
  await assert.rejects(
    runDriver({ ...common, files: [files[0], files[0]] }),
    /both historical/,
  );
  await assert.rejects(
    runDriver({
      ...common,
      files: [files[0], { ...files[1], path: "../outside" }],
    }),
    /both historical/,
  );
  await assert.rejects(
    runDriver({ ...common, files, driver: Buffer.alloc(0) }),
    /file size/,
  );
  await assert.rejects(
    runDriver({
      ...common,
      files: [files[0], { ...files[1], content: Buffer.alloc(1024 ** 2 + 1) }],
    }),
    /file size/,
  );
});

// Opt in only after preparing the pinned Linux runtime. Fixtures are fixed,
// trusted diagnostics. The normal test suite does not start WSL or a VM.
const live = {
  skip: process.env.OWB_RUN_REFERENCE_TESTS !== "1",
  timeout: 150_000,
};
test(
  "fresh, read-only offline files support TypeScript stripping and JSONL",
  live,
  async () => {
    for (let i = 0; i < 2; i++)
      assert.deepEqual(await runDriver({ files, driver, verify }), {
        done: true,
      });
  },
);
test(
  "driver rejects malformed, truncated, oversized or surplus diagnostics",
  live,
  async () => {
    const verify = (exchange: (m: unknown) => Promise<unknown>) =>
      exchange({ op: "check" });
    for (const [code, reason] of [
      ["console.log('invalid')", /Invalid diagnostic JSON/],
      ["process.stdout.write('{}')", /Truncated/],
      ["console.log('x'.repeat(300000))", /frame too long|frame length/],
      ["console.log('{}');console.log('{}')", /unexpected/],
    ] as const)
      await assert.rejects(
        runDriver({ files, driver: Buffer.from(code), verify }),
        reason,
      );
  },
);
