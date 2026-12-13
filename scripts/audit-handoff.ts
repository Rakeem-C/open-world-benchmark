import { readFileSync } from "node:fs";
import { handoff } from "../src/operations/handoff";
import { cases } from "../src/operations/public-roster";
import { reportControls } from "../src/operations/grader-audit";
import { replay, suiteDigest } from "../src/operations/evaluate";

const controls = handoff.map((t) => {
  const probes = reportControls(t, handoff);
  if (!probes.screened || !replay(t, t.reference, t.final).passed)
    throw Error(t.id);
  return { id: t.id, ...probes };
});
const load = (name: string) =>
  JSON.parse(readFileSync("public/crm-" + name + ".json", "utf8"));
const sources = [
  "workflows",
  "recovery",
  "dispatch",
  "queue",
  "meeting",
  "portfolio",
  "judgment",
  "cascade",
  "renewal",
  "resync",
  "receipts",
];
const groups = sources.flatMap((name) =>
  [load(name)].flat().map((data, i) => ({ data, round: i + 1 })),
);
const rows = [];
for (const { round, data: group } of [
  ...groups,
  ...load("judgment-repeats").map((data: unknown, i: number) => ({
    data,
    round: i + 2,
  })),
]) {
  for (const m of group.models) {
    for (const row of m.rows ?? m.cases) {
      const i = cases.findIndex((t) => t.id === row.id);
      if (i < 0) throw Error(row.id);
      const run = (task: (typeof cases)[number]) =>
        replay(
          task,
          row.actions,
          row.final ?? { status: "pending", summary: "" },
          row.submitted ?? !row.timeout,
        );
      const original = run(cases[i]),
        current = run(handoff[i]);
      rows.push({
        id: row.id,
        model: m.identity?.model ?? m.model,
        round: round,
        original: original.verdict,
        handoff: current.verdict,
        changed: original.verdict !== current.verdict,
      });
    }
  }
}
if (
  rows.length !== 256 ||
  new Set(rows.map((r) => [r.model, r.id, r.round].join("/"))).size !== 256
)
  throw Error("Incomplete replay");
console.log(
  JSON.stringify(
    {
      scope:
        "Retrospective grading of original public transcripts. No fresh attempts under the revised instructions.",
      suiteDigest: suiteDigest(handoff),
      controls,
      rows,
    },
    null,
    2,
  ),
);
