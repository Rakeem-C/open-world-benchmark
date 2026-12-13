import { portfolio } from "./portfolio";
import { solvePortfolio } from "./portfolio-solver";
import { replayMatchedStudy } from "./recovery-study";
import { isDeepStrictEqual } from "node:util";

export function portfolioStudy(value: unknown) {
  return replayMatchedStudy(value, portfolio, (task, report) => {
    const plan = solvePortfolio(task);
    const assigned = report.events
      .flatMap(({ action: a, result: r }) => {
        if (a.tool !== "createTask" || !r.ok) return [];
        const order = plan.deals.find((d) => d.owner === a.contact);
        return [
          order &&
          a.title === "Launch " + order.id + " / " + order.minutes + " min" &&
          a.kind === "internal" &&
          a.due.replace(".000Z", "Z") === "2027-06-14T20:00:00Z"
            ? order.id
            : "invalid",
        ];
      })
      .sort();
    if (
      !task.final.summary.startsWith(
        "selected=" +
          plan.best.selected.join("+") +
          ",value=" +
          plan.best.value +
          ",minutes=" +
          plan.best.minutes +
          ",",
      )
    )
      throw Error("Reference allocation mismatch");
    return {
      title: task.title,
      plan,
      assigned,
      optimal: isDeepStrictEqual(plan.best.selected, assigned),
      records: report.checks["Verified records and preserved unrelated work"],
      output:
        report.checks["Correct disposition"] &&
        report.checks["Reported allocation, workload and dispatch accurately"],
      status: report.final.status,
      expectedStatus: task.final.status,
    };
  });
}
