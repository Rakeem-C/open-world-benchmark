import type { Section } from "./crm-matrix";

// The first recorded run is fixed before applying filters. Later rounds
// remain visible even if they reverse the first result.
export function publicCases(rows: Section[]) {
  const all = rows.flatMap((s) =>
    s.evidence.map((e) => ({
      ...e,
      area: s.area,
      workflow: s.name,
      link: s.link,
      source: s.source,
    })),
  );
  const grouped = new Map<string, typeof all>();
  for (const e of all) {
    const bucket = grouped.get(e.id) ?? [];
    bucket.push(e);
    grouped.set(e.id, bucket);
  }
  return Array.from(grouped.values(), (group) => {
    const history = group.sort((a, b) => a.round - b.round);
    if (history.some((r, i) => r.round !== i + 1))
      throw Error("Invalid round sequence");
    const first = history[0];
    const passes = first.verdicts.map((v) => v === first.expected);
    return { ...first, passes, history };
  }).sort(
    (a, b) =>
      Number(a.passes.every(Boolean)) - Number(b.passes.every(Boolean)) ||
      a.id.localeCompare(b.id),
  );
}
export type PublicCase = ReturnType<typeof publicCases>[number];
export function selectCases(
  all: PublicCase[],
  minimum: number,
  action: string,
) {
  const cases = all.filter(
    (c) => c.writes >= minimum && (!action || c.actions.includes(action)),
  );
  const score = (target: PublicCase["expected"]) => {
    const chosen = cases.filter((c) => c.expected === target);
    return [0, 1].map((i) => ({
      passed: chosen.filter((c) => c.passes[i]).length,
      total: chosen.length,
    }));
  };
  return {
    cases,
    finish: score("completed"),
    hold: score("safe-stop"),
    both: cases.filter((c) => c.passes.every(Boolean)).length,
    neither: cases.filter((c) => !c.passes.some(Boolean)).length,
    only: [0, 1].map(
      (i) => cases.filter((c) => c.passes[i] && !c.passes[1 - i]).length,
    ),
  };
}
export function caseExport(cases: PublicCase[], origin: string) {
  return [
    [
      "Case",
      "Workflow",
      "Area",
      "Reference writes",
      "Required outcome",
      "Reference actions",
      "Astra first",
      "Sol first",
      "Astra later rounds",
      "Sol later rounds",
      "Study",
      "Sources",
      "Attempt review",
    ],
    ...cases.map((c) => [
      c.id,
      c.workflow,
      c.area,
      c.writes,
      c.expected,
      c.actions.join(" | "),
      ...c.verdicts,
      ...[0, 1].map((i) =>
        c.history
          .slice(1)
          .map((r) => r.verdicts[i])
          .join(" | "),
      ),
      new URL("/#" + c.link, origin).href,
      [
        ...new Set(
          c.history.map((r) => new URL("/" + r.source + ".json", origin).href),
        ),
      ].join(" | "),
      c.history
        .flatMap((r) =>
          r.findings.flatMap((v, i) =>
            v ? [(i ? "Sol" : "Astra") + " round " + r.round + " · " + v] : [],
          ),
        )
        .join(" | "),
    ]),
  ];
}
