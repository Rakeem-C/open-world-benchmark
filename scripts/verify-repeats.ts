import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  judgmentRounds,
  reliability,
} from "../src/operations/judgment-repeats";
import { pairedStudy } from "../src/operations/paired-study";
const read = (id: string) =>
  JSON.parse(readFileSync("public/crm-" + id + ".json", "utf8"));
const first = read("judgment");
const connector = createHash("sha256")
  .update(
    readFileSync("scripts/operator-codex.mjs", "utf8").replaceAll("\r\n", "\n"),
  )
  .digest("hex");
if (first.execution.connectorSha256 !== connector)
  throw Error("Changed connector");
const rounds = judgmentRounds(first, read("judgment-repeats"));
for (const m of reliability(rounds, pairedStudy(read("pairs")))) {
  console.log(m.model, m.passed + "/36 passed", m.stable + "/6 consistent");
  for (const g of m.groups)
    console.log(g.title, g.pairs + "/3 pairs", g.misses.join(", "));
}
console.log(
  "Public replay and private arithmetic only. Local model records have no independent attestation.",
);
