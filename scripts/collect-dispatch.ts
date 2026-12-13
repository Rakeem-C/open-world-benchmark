// Publish only synthetic CRM actions, final reports and receipt bindings.
import { readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { dispatch } from "../src/operations/dispatch";
import { dispatchStudy } from "../src/operations/dispatch-study";
import { suiteDigest } from "../src/operations/evaluate";
import { fingerprint } from "../src/core/schema";

const dirs = process.argv.slice(2);
if (dirs.length !== 2) throw Error("Expected two completed dispatch batches");
const batches = dirs.map((dir) =>
  dispatch.map((t) => {
    const { digest, ...r } = JSON.parse(
      readFileSync(join(dir, t.id + ".json"), "utf8"),
    );
    if (
      fingerprint(r) !== digest ||
      r.id !== t.id ||
      r.runId !== basename(dir) + "/" + t.id
    )
      throw Error("Source receipt mismatch");
    return { ...r, digest };
  }),
);
const execution = batches[0][0].execution;
const models = batches.map((rows, i) => ({
  identity: rows[0].identity,
  batch: basename(dirs[i]),
  cases: rows.map(({ id, binding, submitted, report, digest }) => ({
    id,
    binding,
    submitted,
    actions: report.events.map((e: { action: unknown }) => e.action),
    final: report.final,
    digest,
  })),
}));
const data = { suiteDigest: suiteDigest(dispatch), execution, models };
dispatchStudy(data);
writeFileSync(
  "public/crm-dispatch.json",
  JSON.stringify(data, null, 2) + "\n",
  { flag: "wx" },
);
