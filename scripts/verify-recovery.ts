import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { recoveryStudy } from "../src/operations/recovery-study";
const data = JSON.parse(
  readFileSync(process.argv[2] ?? "public/crm-recovery.json", "utf8"),
);
const models = recoveryStudy(data);
const connector = createHash("sha256")
  .update(
    readFileSync("scripts/recovery-connector.mjs.txt", "utf8").replaceAll("\r\n", "\n"),
  )
  .digest("hex");
if (data.execution.connectorSha256 !== connector)
  throw Error("Connector differs from collection version");
console.log(
  "Local replay only. This verifies reproducibility, not provider attestation.",
);
for (const m of models)
  console.log(
    m.identity.model,
    m.passed + "/6",
    m.pairs + "/3 pairs",
    m.rows.map((r) => r.verdict).join(", "),
  );
