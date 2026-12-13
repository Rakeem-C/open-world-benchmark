// Publish only synthetic CRM actions, final reports and receipt bindings.
import { readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { dispatch } from "../src/operations/dispatch";
import { dispatchStudy } from "../src/operations/dispatch-study";
import { suiteDigest } from "../src/operations/evaluate";
import { fingerprint } from "../src/core/schema";

import { queue } from "../src/operations/queue";
import { queueStudy } from "../src/operations/queue-study";
import type { Scenario } from "../src/operations/types";

function collect(dirs: string[], plan: Scenario[]) {
  if (dirs.length !== 2) throw Error("Expected two completed dispatch batches");
  const batches = dirs.map((dir) =>
    plan.map((t) => {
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
  return { suiteDigest: suiteDigest(plan), execution, models };
}
const args = process.argv.slice(2);
const repeated = args[0] === "--queue";
const data = repeated
  ? [collect(args.slice(1, 3), queue), collect(args.slice(3), queue)]
  : collect(args, dispatch);
if (repeated) queueStudy(data);
else dispatchStudy(data);
writeFileSync(
  repeated ? "public/crm-queue.json" : "public/crm-dispatch.json",
  JSON.stringify(data, null, 2) + "\n",
  { flag: "wx" },
);
