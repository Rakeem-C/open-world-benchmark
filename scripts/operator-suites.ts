import { desk, region } from "../src/operations/desk";
import { field } from "../src/operations/field";
import { shift } from "../src/operations/shift";
import { handoff } from "../src/operations/handoff";
import { screened } from "../src/operations/screened";
import { receipts } from "../src/operations/receipts";
import { renewal } from "../src/operations/renewal";
import { resync } from "../src/operations/resync";
import { cascade } from "../src/operations/cascade";
import { judgment } from "../src/operations/judgment";
import { portfolio } from "../src/operations/portfolio";
import { meeting } from "../src/operations/meeting";
import { queue, queueV1 } from "../src/operations/queue";
import { parseArgs } from "node:util";
import { scenarios as starter } from "../src/operations/scenarios";
import { scenarios as full } from "../src/operations/catalog";
import { recovery } from "../src/operations/recovery";
import { dispatch } from "../src/operations/dispatch";

import { cases } from "../src/operations/public-roster";
export { cases };
// Individual DSK and REG cases can be launched by ID, like the main roster.
// Keep the historical --crm and --handoff denominators frozen.
export const availableCases = [...cases, ...desk, ...region];
export const suiteOptions = {
  field: { type: "boolean" },
  desk: { type: "boolean" },
  region: { type: "boolean" },
  handoff: { type: "boolean" },
  screened: { type: "boolean" },
  crm: { type: "boolean" },
  shift: { type: "boolean" },
  receipts: { type: "boolean" },
  renewal: { type: "boolean" },
  resync: { type: "boolean" },
  cascade: { type: "boolean" },
  judgment: { type: "boolean" },
  portfolio: { type: "boolean" },
  meeting: { type: "boolean" },
  "queue-v1": { type: "boolean" },
  queue: { type: "boolean" },
  full: { type: "boolean" },
  recovery: { type: "boolean" },
  dispatch: { type: "boolean" },
} as const;

type Flags = Partial<Record<keyof typeof suiteOptions, boolean>>;
export function selectSuite(flags: Flags) {
  if (
    Object.keys(suiteOptions)
      .map((k) => flags[k as keyof Flags])
      .filter(Boolean).length > 1
  )
    throw Error("Choose one suite");
  if (flags.field) return field;
  if (flags.desk) return desk;
  if (flags.region) return region;
  if (flags.shift) return shift;
  if (flags.receipts) return receipts;
  if (flags.handoff) return handoff;
  if (flags.screened) return screened;
  if (flags.crm) return cases;
  if (flags.renewal) return renewal;
  if (flags.resync) return resync;
  if (flags.cascade) return cascade;
  if (flags.judgment) return judgment;
  if (flags.portfolio) return portfolio;
  if (flags.meeting) return meeting;
  if (flags["queue-v1"]) return queueV1;
  if (flags.queue) return queue;
  if (flags.dispatch) return dispatch;
  if (flags.recovery) return recovery;
  return flags.full ? full : starter;
}

export function parseSuite(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    options: suiteOptions,
    allowPositionals: true,
  });
  return { scenarios: selectSuite(values), positionals, full: !!values.full };
}
