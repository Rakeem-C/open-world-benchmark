import { readFileSync } from "node:fs";
import { verifyStudy } from "../src/operations/study";
const study = verifyStudy(
  JSON.parse(readFileSync(process.argv[2] ?? "public/crm-study.json", "utf8")),
);
console.log(
  "Local replay only. Session identities are not authenticated by this command.",
);
for (const m of study.models)
  console.log(
    m.model,
    m.rows.map((row) => row.id + " " + row.verdict).join(", "),
  );
