import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dispatchStudy } from "../src/operations/dispatch-study";

const data = JSON.parse(
  readFileSync(process.argv[2] ?? "public/crm-dispatch.json", "utf8"),
);
const results = dispatchStudy(data);
const sha = createHash("sha256")
  .update(
    readFileSync("scripts/operator-codex.mjs", "utf8").replaceAll("\r\n", "\n"),
  )
  .digest("hex");
if (sha !== data.execution.connectorSha256)
  throw Error("Collection connector mismatch");
for (const m of results) {
  const { provider, model, reasoningEffort } = m.identity;
  console.log(
    JSON.stringify({
      provider,
      model,
      reasoningEffort,
      passed: m.passed,
      pairs: m.pairs,
      records: m.rows.filter((r) => r.records).length,
      deliveries: m.rows.filter((r) => r.delivery).length,
      exports: m.rows.filter((r) => r.exported).length,
    }),
  );
  for (const row of m.rows)
    console.log(row.id, row.verdict, row.steps, row.critical, row.failures);
}
