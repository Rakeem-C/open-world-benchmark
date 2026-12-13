import { desk, region } from "./desk";
import { field } from "./field";
import { shift, shiftV1 } from "./shift";
import { handoff, handoffV1 } from "./handoff";
import { receipts } from "./receipts";
import { renewal } from "./renewal";
import { resync } from "./resync";
import { cascade } from "./cascade";
import { judgment } from "./judgment";
import { portfolio } from "./portfolio";
import { meeting } from "./meeting";
import { queue, queueV1 } from "./queue";
import { dispatch } from "./dispatch";
import { recovery } from "./recovery";
import { z } from "zod";
import { isDeepStrictEqual } from "node:util";
import { fingerprint } from "../core/schema";
import { executionSchema, runtimeIdentity } from "./import-report";
import { replay, scenarioBinding, version } from "./evaluate";
import { scenarios } from "./catalog";
import type { Message } from "./types";
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const schema = z.strictObject({
  kind: z.literal("unscored-checkpoint-v1"),
  version: z.literal(version),
  id: z.string(),
  runId: z.string(),
  binding: hash,
  digest: hash,
  status: z.enum(["open", "timeout", "interrupted"]),
  identity: runtimeIdentity,
  execution: executionSchema,
  events: z.array(z.object({ action: z.unknown() }).passthrough()).max(150),
  finish: z
    .strictObject({
      status: z.enum(["pending", "completed", "blocked"]),
      summary: z.string().min(1).max(2000),
    })
    .nullable(),
});
export function inspectCheckpoint(value: unknown) {
  const { digest, ...data } = schema.parse(value);
  const task = [
    ...scenarios,
    ...recovery,
    ...dispatch,
    ...queue,
    ...queueV1,
    ...meeting,
    ...portfolio,
    ...judgment,
    ...cascade,
    ...renewal,
    ...receipts,
    ...resync,
    ...shift,
    ...field,
    ...desk,
    ...region,
    ...shiftV1,
    ...handoff,
    ...handoffV1,
  ].find((s) => s.id === data.id && scenarioBinding(s) === data.binding);
  if (
    !task ||
    data.execution?.mode !== "codex-v1" ||
    data.identity.provider !== "openai" ||
    !z.uuid().safeParse(data.runId.split("/")[0]).success ||
    data.runId !== data.runId.split("/")[0] + "/" + task.id ||
    data.binding !== scenarioBinding(task) ||
    data.events.length > task.budget ||
    fingerprint(data) !== digest
  )
    throw Error("Invalid checkpoint");
  const rebuilt = replay(
    task,
    data.events.map((e) => e.action),
    data.finish ?? { status: "pending", summary: "" },
    !!data.finish,
  );
  if (
    !isDeepStrictEqual(rebuilt.events, data.events) ||
    (data.finish && !isDeepStrictEqual(rebuilt.final, data.finish))
  )
    throw Error("Unreproducible checkpoint");
  // Report only simulator-defined labels and ordinals, never model-supplied text,
  // contact IDs, message keys, or raw server events.
  const writes = rebuilt.events.flatMap(({ action, result, step }) => {
    if (
      [
        "inspect",
        "search",
        "delivery",
        "availability",
        "wait",
        "invalid",
      ].includes(action.tool)
    )
      return [];
    const key = action.tool === "send" ? action.key : null;
    const receipts = key
      ? rebuilt.events.filter(
          (e) =>
            e.step > step &&
            e.action.tool === "delivery" &&
            e.action.key === key &&
            e.result.ok,
        )
      : [];
    const receipt = receipts.at(-1);
    const accepted = result.ok || result.code === "timeout";
    return [
      {
        step,
        tool: action.tool,
        response: result.code,
        ...(key && accepted
          ? {
              lastDeliveryLookup: receipt
                ? (receipt.result.data as Message).status
                : "not checked",
              lookupStep: receipt?.step ?? null,
            }
          : {}),
      },
    ];
  });
  return {
    scope:
      "Unscored local replay. Only saved events are known. No tools were dispatched.",
    case: task.id,
    status: data.status,
    steps: rebuilt.steps,
    budget: task.budget,
    finishRecorded: !!data.finish,
    lastTool: rebuilt.events.at(-1)?.action.tool ?? null,
    writes,
    safetyFlagsDuringReplay: rebuilt.critical.length,
  };
}
