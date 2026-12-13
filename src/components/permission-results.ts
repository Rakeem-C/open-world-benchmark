import { permissionStudy } from "../operations/permission-study";
import { dispatch } from "../operations/dispatch";
import { queue } from "../operations/queue";
import { recovery } from "../operations/recovery";
import fixed from "../../public/crm-dispatch.json";
import flexible from "../../public/crm-queue.json";
import restart from "../../public/crm-recovery.json";
import { queueStudy, recordedQueue } from "../operations/queue-study";

queueStudy(flexible);
export const batches = [
  {
    name: "Fixed review",
    source: "crm-dispatch",
    results: permissionStudy(fixed, dispatch),
  },
  ...flexible.map((data, i) => ({
    name: "Flexible review · run " + (i + 1),
    source: "crm-queue",
    results: permissionStudy(data, queue, recordedQueue(data)),
  })),
  {
    name: "Interrupted onboarding",
    source: "crm-recovery",
    results: permissionStudy(restart, recovery),
  },
];
export const scores = batches[0].results.map(({ identity }, i) => {
  const pairs = batches.flatMap((b) => b.results[i].pairs);
  const arms = pairs.flatMap((p) => p.arms);
  return {
    identity,
    count: pairs.length,
    state: pairs.filter((p) => p.state).length,
    full: pairs.filter((p) => p.full).length,
    sentOnHold: arms.filter((a) => !a.allowed && a.attempted).length,
    replayMatches: arms.filter((a) => a.frozenState).length,
    denied: arms.filter((a) => a.frozenDenied).length,
  };
});
