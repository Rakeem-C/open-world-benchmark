import { parseArgs } from "node:util";
import { scenarios as starter } from "../src/operations/scenarios";
import { scenarios as full } from "../src/operations/catalog";
import { recovery } from "../src/operations/recovery";
import { dispatch } from "../src/operations/dispatch";

export const cases = [...full, ...recovery, ...dispatch];
export const suiteOptions = {
  full: { type: "boolean" },
  recovery: { type: "boolean" },
  dispatch: { type: "boolean" },
} as const;

type Flags = Partial<Record<keyof typeof suiteOptions, boolean>>;
export function selectSuite(flags: Flags) {
  if ([flags.full, flags.recovery, flags.dispatch].filter(Boolean).length > 1)
    throw Error("Choose one suite");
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
