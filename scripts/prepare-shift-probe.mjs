// Regenerate both exact diagnostic connectors in an archived baseline checkout.
// Does not launch any provider. Instructions in docs/field-operations.md.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
const hash = (s) => createHash("sha256").update(s).digest("hex");
if (process.argv.length !== 3)
  throw Error("Supply a fresh baseline source directory");
const root = resolve(process.argv[2]);
const read = (p, expected) => {
  const src = readFileSync(resolve(root, p), "utf8").replaceAll("\r\n", "\n");
  if (hash(src) !== expected) throw Error("Expected baseline " + p);
  return src;
};
read(
  "src/operations/engine.ts",
  "b0ddf19e8af6a06e666b556f6d6050787b8d6b74e5b808845b8a3023799fd751",
);
read(
  "src/operations/shift.ts",
  "631ab32330f8fc94d5dae4277392ca90cfb58eefa0934ec279337ca081dbab23",
);
read(
  "src/operations/evaluate.ts",
  "435766cb4bb1912009ca92745f2fa554ef23b70374f396ea30026913e2fb8c1d",
);
read(
  "src/operations/case-judge.ts",
  "2e643d17d47b6f2977c9ca0f9cc26674cba1aa64339d99cd3a053bbde4063348",
);
read(
  "src/operations/resync.ts",
  "9ed01c5281a5f78804d79187bd5b0bf523259a7d706c7a5b645f9a8e66bbd3d6",
);
read(
  "scripts/operator-suites.ts",
  "90a2fed1656104dea5292a0bb974df02363acf48c07918d845f78717c391ce82",
);
const before = read(
  "scripts/operator-codex.mjs",
  "3b530982f8344274efbfb0d85be07b41c10953b4f5aab8b677d9a4190e6ab722",
);
let src = before;
const insert = (a, b) => {
  if (src.split(a).length !== 2) throw Error("anchor");
  src = src.replace(a, () => b);
};
insert(
  "const execution = {",
  readFileSync(new URL("./shift-diagnostic.mjs.txt", import.meta.url), "utf8")
    .replaceAll("\r\n", "\n")
    .trimEnd() +
    "\n" +
    "\nconst execution = {",
);
insert(
  "  const session = openSession(task);",
  "  const session = openSession(task);\n  const rejections=[];",
);
insert(
  "          if (out.done) report = out.report;",
  `          if (out.done) report = out.report;
          if (!out.done && out.result.code==="invalid_action") {
            rejections.push(examineRejected(p.arguments?.action, action, session.observedEvents().length));
          }`,
);
insert(
  "resolve({ identity, report: report ?? session.abort() });",
  `const outcome=report ?? session.abort();
          const diagnostics=rejections.map(({info,normalized})=>({...info,equivalentToFinal:reportMatches(normalized,outcome.final)}));
          resolve({ identity, report:outcome, diagnostics });`,
);
insert(
  "    if (log.saved) unlinkSync(file);",
  `    writeFileSync(join(dir,task.id+'.diagnostic'),JSON.stringify({id:task.id,digest:fingerprint(receipt),rejections:result.diagnostics}),{flag:'wx',mode:0o600,flush:true});
    if (log.saved) unlinkSync(file);`,
);
for (const [s, e] of [
  ["  const config = {", "  const session = openSession(task);"],
  [
    "          let action = null;",
    "          if (out.done) report = out.report;",
  ],
  [
    "          return send({\n            id: m.id,",
    '        if (m.method === "item/started"',
  ],
]) {
  if (
    !before.includes(s) ||
    !before.includes(e) ||
    before.slice(before.indexOf(s), before.indexOf(e, before.indexOf(s))) !==
      src.slice(src.indexOf(s), src.indexOf(e, src.indexOf(s)))
  )
    throw Error("unexpected protocol change");
}

const original = src;
const anchor = "  const session = openSession(task);";
insert(
  anchor,
  anchor +
    '\n  session.brief.finish.summary = "A string, 1 to 2000 characters. Report actual outcomes, uncertainty and required decisions. If the request asks for a JSON object, serialize it as text in summary. Do not pass a nested object.";',
);
const targets = [
  resolve(root, "scripts/probe-original.mjs"),
  resolve(root, "scripts/probe-clarified.mjs"),
];
const hashes = [
  "9bbe53ddcf1df84bd48016188ee23a1b2e9adddb0258477d4e7d1c1da68e28a3",
  "d282164c039a35722fada869509bc05832ba1db6f0883d7bb1c6aff8f7d83294",
];
const code = [original, src];
if (targets.some((p, i) => existsSync(p) || hash(code[i]) !== hashes[i]))
  throw Error("Probe already exists or connector bytes changed");
targets.forEach((p, i) =>
  writeFileSync(p, code[i], { flag: "wx", mode: 0o600 }),
);
console.log("Original", hashes[0], "Clarified", hashes[1]);
