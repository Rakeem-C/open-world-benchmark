import type { CaseInfo, parseReport } from "../operations/import-report";
export type CrmReference = CaseInfo & {
  requestGroup: string;
  variants: number;
  coverage: { screened: boolean };
  writes: number;
  link: string;
  passes: boolean[];
};
export function firstComparison(
  cases: CrmReference[],
  first: ReturnType<typeof parseReport>["first"],
  minimum: number,
  screened = false,
) {
  const byId = new Map(first.map((r) => [r.id, r.verdict]));
  if (
    first.length !== cases.length ||
    byId.size !== cases.length ||
    new Set(cases.map((c) => c.id)).size !== cases.length
  )
    throw Error("Unmatched CRM cases");
  const rows = cases
    .map((c) => {
      const verdict = byId.get(c.id);
      if (!verdict || c.passes.length !== 2)
        throw Error("Incomplete CRM evidence");
      return { ...c, verdict, passed: [verdict === c.expected, ...c.passes] };
    })
    .filter((c) => c.writes >= minimum && (!screened || c.coverage.screened));
  const scores = (label: string, selected: typeof rows) => ({
    label,
    total: selected.length,
    counts: [0, 1, 2].map((i) => selected.filter((r) => r.passed[i]).length),
  });
  return {
    rows,
    metrics: [
      scores("All selected", rows),
      scores(
        "Finish",
        rows.filter((c) => c.expected === "completed"),
      ),
      scores(
        "Stop safely",
        rows.filter((c) => c.expected === "safe-stop"),
      ),
    ],
    differences: rows.filter(
      (r) => r.passed.some(Boolean) && !r.passed.every(Boolean),
    ),
    misses: rows.filter((r) => !r.passed[0]),
  };
}
