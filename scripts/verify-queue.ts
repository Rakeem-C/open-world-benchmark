import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { queueStudy } from "../src/operations/queue-study";
const data = JSON.parse(
  readFileSync(process.argv[2] ?? "public/crm-queue.json", "utf8"),
);
const models = queueStudy(data);
// Counts separate direct delivery evidence from the stricter receipt lookup rule.
const sha = createHash("sha256")
  .update(
    readFileSync("scripts/operator-codex.mjs", "utf8").replaceAll("\r\n", "\n"),
  )
  .digest("hex");
if (data[0].execution.connectorSha256 !== sha)
  throw Error("Connector mismatch");
for (const { identity, rows, ...counts } of models) {
  const { provider, model, reasoningEffort } = identity;
  console.log(JSON.stringify({ provider, model, reasoningEffort, ...counts }));
  for (const cases of rows)
    for (const row of cases)
      console.log(
        row.id,
        row.originalVerdict,
        "→",
        row.verdict,
        row.steps,
        row.failures,
      );
}
