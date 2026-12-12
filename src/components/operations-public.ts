import { measuredTrials } from "./published-workflows";
import { replay, type Example } from "../operations/evaluate";
import type { Scenario } from "../operations/types";

// Only public tool observations and outcomes are sent to the replay viewer.
export function withPartial(scenario: Scenario, example: Example) {
  if (scenario.id !== example.id) throw Error("Replay identity mismatch");
  return {
    ...example,
    trials: measuredTrials(scenario),
    partial: replay(scenario, scenario.reference.slice(0, 2), {
      status: "pending",
      summary:
        "I reviewed the available records but left the request unfinished.",
    }),
  };
}
