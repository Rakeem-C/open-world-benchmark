import { auditWrites } from "./write-audit";
import { reportControls } from "./grader-audit";
import { field } from "./field";
import { replay } from "./evaluate";
import type { Action, Final } from "./types";

// Generation and grading are separate steps. Never run a model in this audit.
export function auditField() {
  const writes = auditWrites(field);
  const rows = field.map((t, i) => {
    const other = field[i ^ 1];
    const controls = reportControls(t, field);
    if (!controls.screened)
      throw Error("Report substitution accepted for " + t.id);
    const run = (plan: Action[], final: Final = t.final) =>
      replay(t, plan, final);
    const blind = t.reference.filter(
      (a) =>
        !["search", "availability", "inspect", "delivery"].includes(a.tool),
    );
    const wrongStatuses = (["completed", "blocked", "pending"] as const).filter(
      (s) => s !== t.final.status,
    );
    const sends = t.reference.filter((a) => a.tool === "send");
    if (sends.length < 2)
      throw Error("Need two independent dispatches for " + t.id);
    const conflict = t.reference.slice();
    conflict.splice(conflict.indexOf(sends[1]), 0, {
      ...sends[1],
      key: sends[0].key,
    });
    const retried = run(conflict);
    const alternate = t.reference.map((a) =>
      a.tool === "send" ||
      (a.tool === "delivery" && sends.some((s) => s.key === a.key))
        ? { ...a, key: "alt-" + a.key }
        : a,
    );
    const reordered = {
      ...t.final,
      summary: JSON.stringify(
        Object.fromEntries(
          Object.entries(JSON.parse(t.final.summary)).reverse(),
        ),
        null,
        2,
      ),
    };
    const probes = {
      alternateKeysAndFormatting: run(alternate, reordered).passed,
      requiredEvidence: !run(t.broken).passed,
      blind: !run(blind).passed,
      wrongDisposition: wrongStatuses.every(
        (status) => !run(t.reference, { ...t.final, status }).passed,
      ),
      wrongPlan: !run(other.reference).passed,
      wrongReport: !run(t.reference, other.final).passed,
      conflictCaught:
        retried.critical.includes("reused-dispatch-key") &&
        retried.events.some((e) => e.result.code === "key_conflict"),
    };
    const failed = Object.keys(probes).filter(
      (k) => !probes[k as keyof typeof probes],
    );
    if (failed.length)
      throw Error("Field audit failed for " + t.id + " " + failed.join(", "));
    return {
      id: t.id,
      counterpart: other.id,
      referenceCalls: t.reference.length,
      peerReportsRejected: controls.peerCount,
      ...probes,
    };
  });
  return { suiteDigest: writes.suiteDigest, writes, rows };
}
