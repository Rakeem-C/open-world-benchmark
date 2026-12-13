import { demoStudy } from "./dispatch-study";
import { queue } from "./queue";
import { z } from "zod";
export function queueStudy(data: unknown) {
  const rounds = z.array(z.unknown()).length(2).parse(data);
  const batches = new Set<string>();
  const hashes = new Set<string>();
  for (const raw of rounds) {
    const round = z
      .object({
        models: z.array(z.object({ batch: z.string() })),
        execution: z.object({ connectorSha256: z.string() }),
      })
      .parse(raw);
    for (const m of round.models) batches.add(m.batch);
    hashes.add(round.execution.connectorSha256);
  }
  if (batches.size !== 4 || hashes.size !== 1)
    throw Error("Expected four distinct batches from one connector");
  const runs = rounds.map((r) => demoStudy(r, queue));
  return runs[0].map(({ identity }, i) => {
    const attempts = runs.map((r) => r[i]);
    const rows = queue.map((_, j) => attempts.map((a) => a.rows[j]));
    const all = rows.flat();
    return {
      identity,
      rows,
      passed: all.filter((r) => r.passed).length,
      stable: rows.filter((pair) => pair.every((r) => r.passed)).length,
      pairs: attempts.reduce((n, m) => n + m.pairs, 0),
      early: all.filter((r) => r.firstReview === 3).length,
      current: all.filter((r) => r.currentReview).length,
      records: all.filter((r) => r.records).length,
      evidence: all.filter((r) => r.deliveryEvidence).length,
      delivery: all.filter((r) => r.delivery).length,
      exported: all.filter((r) => r.exported).length,
    };
  });
}
