import type { Scenario } from "./types";
import type { Report } from "./evaluate";
import type { z } from "zod";
import type { recordedTrialSchema } from "./judgment-study";
import { modelDeadline } from "./evaluate";
export const trialConnector =
  "f7f7bd9a88e55baf29b778da7216fe4cce855f80ad1d78da71a8410ddf0219e0";

export function verifyRoster(
  archive: z.infer<typeof recordedTrialSchema>,
  plan: Scenario[],
) {
  if (
    archive.execution.connectorSha256 !== trialConnector ||
    archive.execution.timeoutMs !== modelDeadline(plan)
  )
    throw Error("Unexpected connector settings");
  const batches = archive.models.flatMap((m) => m.cases.map((c) => c.batch));
  if (
    new Set(batches).size !== batches.length ||
    batches.length !== plan.length * 2
  )
    throw Error("Every trial needs a separate session");
}

export function archiveTrace(t: Scenario, r: Report) {
  return {
    workflow: t.workflow,
    title: t.title,
    status: r.checks["Submitted a final report within budget"]
      ? r.final.status
      : null,
    expectedStatus: t.final.status,
    trace: r.events.map((e) => ({
      step: e.step,
      tool: e.action.tool,
      action: JSON.stringify(e.action),
      result: e.result.code,
      ...(e.action.tool === "delivery" && e.result.ok
        ? { delivery: (e.result.data as { status: string }).status }
        : {}),
    })),
  };
}
