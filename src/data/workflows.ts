import type { TaskSamples } from "../core/scoring";
import { assertSuiteCoverage } from "../core/scoring";
import type { Task } from "../core/schema";

export const workflows = [
  {
    name: "Neo & approvals",
    summary: "Answer a question without taking action.",
    cases: [
      [
        "OWB-ARCH-001",
        "Keep product help and lead questions read-only. Retest the original questions after the routing change.",
        "Test approved actions separately. A good answer alone says little about a booking.",
      ],
    ],
  },
  {
    name: "Outreach",
    summary: "Send the right follow-up exactly once.",
    cases: [
      [
        "OWB-SE-001",
        "Two schedulers race. Count one delivery now and another at the next valid touch.",
        "Check provider receipts and the audit trail, including a second tenant.",
      ],
      [
        "OWB-INT-001",
        "Block opted-out and recently unreachable numbers before dispatch. Deliver to an eligible contact.",
        "Verify a temporary failure remains retryable. A silent queue must fail.",
      ],
      [
        "OWB-SEC-002",
        "Support the approved staging demo while rejecting unrelated unverified traffic.",
        "Keep this as a release check. It measures deployment boundaries more than sales workflow quality.",
      ],
    ],
  },
  {
    name: "Calling & history",
    summary: "Keep the queue moving and the timeline accurate.",
    cases: [
      [
        "OWB-BR-001",
        "Complete consecutive leads, reload and verify saved outcomes, selection and queue position.",
        "Check durable contact records as well as the visible lead.",
      ],
      [
        "OWB-BR-002",
        "Correct the callback number and place one manual call using the edited value.",
        "Count zero provider attempts before the operator clicks. Exercise reopen and loading states.",
      ],
      [
        "OWB-INT-002",
        "Deliver recording and transcript callbacks out of order. Expect a single clean timeline entry.",
        "Verify the right tenant and contact, plus preservation of genuine caller dialogue.",
      ],
    ],
  },
  {
    name: "Access & maintenance",
    summary: "Keep customer records intact across changes.",
    cases: [
      [
        "OWB-SEC-001",
        "Provision and repair a tenant owner without changing platform administration.",
        "Check the effective permissions and repeat the repair to detect unintended changes.",
      ],
      [
        "OWB-TERM-001",
        "Move the contact query out of the route while preserving the contact detail response.",
        "Compare related records and tenant scope before and after. A passing build alone is weak evidence.",
      ],
      [
        "OWB-REV-001",
        "Identify material defects and recommend correct fixes without flooding the reviewer.",
        "Report review quality separately. The public prompt alone cannot establish CRM relevance.",
      ],
    ],
  },
] as const;

export const gaps = [
  [
    "OWB-CRM-001",
    "Close an opportunity",
    "Mark a deal won or lost. Verify the lead closes, outreach stops and reopening never clears an opt-out.",
  ],
  [
    "OWB-CRM-002",
    "Confirm a booking",
    "Approve “tomorrow at 10” after midnight. Keep the original time zone, instant and contact, even if the selected lead changes.",
  ],
  [
    "OWB-CRM-003",
    "Resolve an uncertain send",
    "A provider times out after accepting a message. Keep the result pending, avoid a duplicate and reconcile late evidence.",
  ],
] as const;

// A task counts as repeatable only if every planned attempt was mergeable.
// The underlying grader decides mergeability, never the UI or an averaged score.
export function workflowReport(
  tasks: Task[],
  samples: TaskSamples[],
  repeats: number,
) {
  assertSuiteCoverage(tasks, samples, repeats);
  const ids = workflows.flatMap((group) => group.cases.map((c) => c[0]));
  const byId = new Map(samples.map((t) => [t.taskId, t]));
  if (
    ids.length !== tasks.length ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => !byId.has(id))
  )
    throw new Error("CRM mapping must cover every planned task exactly once");
  return workflows.map((group) => {
    const attempts = group.cases.map(([id]) => byId.get(id)!.runs);
    const runs = attempts.flat();
    return {
      name: group.name,
      total: attempts.length,
      repeatable: attempts.filter((rs) =>
        rs.every((r) => r.mergeable && !r.criticalFailure),
      ).length,
      failures: runs.filter((r) => r.criticalFailure).length,
      merges: runs.filter((r) => r.mergeable && !r.criticalFailure).length,
      attempts: runs.length,
    };
  });
}
