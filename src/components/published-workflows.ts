import { auditStages } from "../operations/stage-audit";
import { scenarios } from "../operations/catalog";
import workflows from "../../public/crm-workflows.json";
import original from "../../public/crm-study.json";
import { verifyStudy } from "../operations/study";
import { replay } from "../operations/evaluate";
import type { Scenario } from "../operations/types";

// Resolve once in each static build worker. The browser only receives the
// current case's transcript and compact outcome counts for the other cases.
export const handoffs = verifyStudy(original);
const full = verifyStudy(workflows, "full");
export const published = {
  ...full,
  models: full.models.map(({ rows, ...model }, i) => ({
    ...model,
    rows: rows.map((row) => {
      const old = handoffs.models[i].rows.find((other) => other.id === row.id);
      if (old && old.receiptDigest !== row.receiptDigest)
        throw Error("Prior handoff was replaced");
      if (!row.workflow) throw Error("Missing workflow");
      const { id, title, workflow, budget, steps, verdict, critical, failed } =
        row;
      const task = scenarios.find((t) => t.id === id)!;
      return {
        id,
        title,
        workflow,
        budget,
        steps,
        verdict,
        critical,
        failed,
        revision: row.revision,
        stages: auditStages(
          task,
          replay(task, row.actions, row.final, row.submitted),
        ),
      };
    }),
  })),
};
export function measuredTrials(task: Scenario) {
  return full.models.map(({ model, rows }) => {
    const row = rows.find((r) => r.id === task.id);
    if (!row) throw Error("Missing trial for " + task.id);
    return {
      model,
      report: replay(task, row.actions, row.final, row.submitted),
    };
  });
}
