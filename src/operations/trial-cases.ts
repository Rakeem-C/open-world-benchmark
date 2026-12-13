import { field } from "./field";
import { desk, region } from "./desk";
import type { TrialArtifacts, FieldRow, DeskRow } from "./workflow-evidence";

const reserveCode = (j: number) =>
  ["A", "B", "C"][Math.floor(j / 5)] + ((j % 5) + 1);
export type DisplayRun = (Omit<FieldRow, "trace"> | Omit<DeskRow, "trace">) & {
  seconds: number;
};
export function trialCases({
  workflow,
  routes,
  regions,
  regionTime,
  fieldTime,
  deskTime,
}: TrialArtifacts) {
  const all = [...field, ...desk, ...region];
  return all.map((t, i) => {
    const route = i >= field.length,
      regional = i >= field.length + desk.length,
      j = regional
        ? i - field.length - desk.length
        : route
          ? i - field.length
          : i;
    const study = regional ? regions : route ? routes : workflow,
      timings = regional ? regionTime : route ? deskTime : fieldTime;
    const pair = study.pairs[Math.floor(j / 2)];
    const rows: DisplayRun[] = study.models.map((m, index) => {
      const { trace, ...r } = m.rows[j];
      if (r.id !== t.id) throw Error("Case order mismatch");
      return { ...r, seconds: timings[index].times[j] };
    });
    const values = rows.map((r) =>
      "earned" in r ? r.earned : Number(r.passed),
    );
    return {
      id: t.id,
      title: t.title,
      workflow: t.workflow,
      twin: all[i ^ 1].id,
      side: j % 2,
      change: pair.change,
      split: values[0] !== values[1] || rows[0].passed !== rows[1].passed,
      request: t.request,
      budget: t.budget,
      reserve: route
        ? reserveCode(
            t.fixture.initial.slots.indexOf(t.fixture.syncOnWin!.booking.at),
          )
        : null,
      expected: t.final.summary,
      affected: route
        ? []
        : workflow.pairs[Math.floor(j / 2)].contacts.map((id) => ({
            contact: id,
            deal:
              t.fixture.initial.deals.find((d) => d.contact === id)?.id ?? id,
          })),
      rows,
    };
  });
}
export type TrialCase = ReturnType<typeof trialCases>[number];
