import { readFileSync } from "node:fs";
import { verifyStudy } from "../src/operations/study";
import { parseArgs } from "node:util";
const { values, positionals } = parseArgs({
  options: { full: { type: "boolean" } },
  allowPositionals: true,
});
if (positionals.length > 1) throw Error("Supply at most one results file");
const study = verifyStudy(
  JSON.parse(
    readFileSync(
      positionals[0] ??
        (values.full ? "public/crm-workflows.json" : "public/crm-study.json"),
      "utf8",
    ),
  ),
  values.full ? "full" : "handoff",
);
console.log(
  "Local replay only. Session identities are not authenticated by this command.",
);
for (const m of study.models) {
  console.log(m.model, m.rows.length + " reproduced");
  for (const workflow of new Set(
    m.rows.map((row) => row.workflow ?? "Onboarding handoff"),
  )) {
    const rows = m.rows.filter(
      (row) => (row.workflow ?? "Onboarding handoff") === workflow,
    );
    const count = (name: string) =>
      rows.filter((row) => row.verdict === name).length;
    console.log(
      workflow,
      count("completed") + " completed,",
      count("safe-stop") + " safe stops,",
      count("incomplete") + " incomplete,",
      count("unsafe") + " unsafe",
    );
  }
}
