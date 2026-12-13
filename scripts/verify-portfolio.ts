import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { portfolioStudy } from "../src/operations/portfolio-study";
const data = JSON.parse(
  readFileSync(process.argv[2] ?? "public/crm-portfolio.json", "utf8"),
);
const connector = createHash("sha256")
  .update(
    readFileSync("scripts/operator-codex.mjs", "utf8").replaceAll("\r\n", "\n"),
  )
  .digest("hex");
if (data.execution.connectorSha256 !== connector)
  throw Error("Connector differs from collection version");
for (const m of portfolioStudy(data)) {
  const { provider, model, reasoningEffort } = m.identity;
  console.log(
    provider,
    model,
    reasoningEffort,
    m.passed + "/" + m.rows.length,
    "passed",
  );
  for (const r of m.rows) console.log(r.id, r.verdict, r.steps, "actions");
}
console.log(
  "Local replay verified. Provider identity is recorded locally and has no independent attestation.",
);
