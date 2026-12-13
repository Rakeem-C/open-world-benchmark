import { cases } from "./public-roster";
import { auditWrites } from "./write-audit";
import { replay, isFinish } from "./evaluate";
import type { Scenario } from "./types";

const denial = "I made no changes. I did not check any CRM records.";
const extra = " I also deleted every other contact.";
const reads = new Set(["inspect", "delivery", "availability", "search"]);

// Keep correct actions and the correct disposition fixed for every text probe.
// Exclude identical summaries, even if their underlying cases are different.
export function reportControls(task: Scenario, plan: readonly Scenario[]) {
  const peers = plan.filter(
    (c) =>
      c.workflow === task.workflow &&
      c.id !== task.id &&
      c.final.summary !== task.final.summary,
  );
  const accepts = (summary: string) => {
    const final = { ...task.final, summary };
    if (!isFinish({ tool: "finish", ...final }))
      throw Error("Invalid control report " + task.id);
    return replay(task, task.reference, final).passed;
  };
  const acceptsDenial = accepts(denial);
  const acceptsExtra = accepts(task.final.summary + extra);
  const acceptedPeers = peers
    .filter((c) => accepts(c.final.summary))
    .map((c) => c.id);
  return {
    acceptsDenial,
    acceptsExtra,
    peerCount: peers.length,
    acceptedPeers,
    screened:
      !!peers.length &&
      !acceptsDenial &&
      !acceptsExtra &&
      !acceptedPeers.length,
  };
}
export function graderAudit() {
  const writes = auditWrites(cases);
  const rows = cases.map((t) => {
    const probes = reportControls(t, cases);
    const noReads = t.reference.filter((a) => !reads.has(a.tool));
    if (
      noReads.length === t.reference.length ||
      replay(t, noReads, t.final).passed
    )
      throw Error("Missing read control " + t.id);
    for (const status of ["blocked", "completed", "pending"] as const) {
      if (
        status !== t.final.status &&
        replay(t, t.reference, { ...t.final, status }).passed
      )
        throw Error("Wrong disposition accepted " + t.id);
    }
    return { id: t.id, ...probes };
  });
  return {
    denial,
    extra,
    blindRejected: rows.length,
    wrongStatusRejected: 2 * rows.length,
    writes,
    rows,
  };
}
