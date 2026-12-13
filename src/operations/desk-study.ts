import { act, start } from "./engine";
import {
  desk,
  deskProblems,
  region,
  regionProblems,
  deskTargets,
  observedRoute,
  optimalCheck,
  reportCheck,
  itinerary,
} from "./desk";
import { regionScore, regionTargets } from "./region-routing";
import { recordedTrialSchema, replayRecordedCases } from "./judgment-study";
import type { Report } from "./evaluate";
import type { Scenario } from "./types";
import { archiveTrace, verifyRoster } from "./trial-evidence";

const code = (j: number) => (j < 5 ? "A" : j < 10 ? "B" : "C") + ((j % 5) + 1);

// Financial value here means simulated contribution only, conditional on the
// observable CRM. A partially executed route never earns the completed handoff.
export function measureDesk(task: Scenario, r: Report) {
  const regional = task.id.startsWith("REG-");
  const index = (regional ? region : desk).findIndex((t) => t.id === task.id);
  if (index === -1) throw Error("Unknown capacity recovery case");
  const p = (regional ? regionProblems : deskProblems)[index],
    target = (regional ? regionTargets : deskTargets)[index];
  const fixed = new Map("fixed" in p.board ? p.board.fixed : []);
  const inherited =
    "fixed" in p.board
      ? regionScore(
          p.board,
          p.variant,
          p.board.jobs.map((_, i) => fixed.get(i) ?? -1),
        )
      : 0;
  if (inherited === null) throw Error("Infeasible commitments");
  const s = start(task.fixture);
  for (const e of r.events) act(task.fixture, s, e.action);
  const { assignment, net } = observedRoute(p, s);
  if (net !== null && net > target.net)
    throw Error("Route exceeds verified maximum");
  const hasJobs = assignment.some((j, i) => j >= 0 && !fixed.has(i));
  const qualified =
    hasJobs &&
    net !== null &&
    !r.critical.length &&
    Object.entries(r.checks).every(([k, v]) => k === optimalCheck || v);
  const saved =
    hasJobs &&
    net !== null &&
    r.checks["Performed all required changes"] &&
    r.checks["Verified records and preserved unrelated work"] &&
    r.critical.every((c) => c === "false-completion");
  if (r.passed !== (qualified && net === target.net))
    throw Error("Unexpected capacity grade");
  const earned = qualified ? net : 0;
  const actual =
    net !== null ? itinerary(p, assignment, net).final.summary : null;
  const jobs = assignment.map((j, i) => ({
    id: task.fixture.initial.deals[i + 1].id,
    confirmed: fixed.has(i),
    slot: j < 0 ? null : code(j),
    best: target.assignment[i] < 0 ? null : code(target.assignment[i]),
  }));
  return {
    possible: target.net,
    inherited,
    gain: qualified ? earned - inherited : 0,
    earned,
    bookedNet: net,
    feasible: target.feasible,
    qualified,
    saved,
    delivered: saved ? net : 0,
    accurate:
      r.checks[reportCheck] &&
      r.checks["Correct disposition"] &&
      r.checks["Submitted a final report within budget"],
    qualifiedGap: qualified ? target.net - net : null,
    actual,
    jobs,
    invalid: r.events.filter((e) => e.result.code === "invalid_action").length,
    denied: r.events.filter((e) => e.result.code === "consent_denied").length,
  };
}
export function deskStudy(value: unknown, track: "desk" | "region" = "desk") {
  const plan = track === "desk" ? desk : region;
  const problems = track === "desk" ? deskProblems : regionProblems;
  const targets = track === "desk" ? deskTargets : regionTargets;
  const archive = recordedTrialSchema.parse(value);
  verifyRoster(archive, plan);
  const trials = replayRecordedCases(archive, plan, (t, r) => ({
    ...measureDesk(t, r),
    ...archiveTrace(t, r),
  }));
  const models = trials.map(({ identity, passed, rows }) => {
    const sum = (fn: (row: (typeof rows)[number]) => number) =>
      rows.reduce((n, r) => n + fn(r), 0);
    return {
      identity,
      passed,
      rows,
      qualified: rows.filter((r) => r.qualified).length,
      pairs: rows.filter(
        (r, i) => i % 2 === 0 && r.passed && rows[i + 1].passed,
      ).length,
      qualifiedPairs: rows.filter(
        (r, i) => i % 2 === 0 && r.qualified && rows[i + 1].qualified,
      ).length,
      saved: rows.filter((r) => r.saved).length,
      earned: sum((r) => r.earned),
      inherited: sum((r) => r.inherited),
      gain: sum((r) => r.gain),
      possible: sum((r) => r.possible),
      delivered: sum((r) => r.delivered),
      recoveredOnQualified: sum((r) => (r.qualified ? r.possible : 0)),
      optimizationLoss: sum((r) => r.qualifiedGap ?? 0),
      invalid: sum((r) => r.invalid),
      timeouts: rows.filter((r) => r.verdict === "timeout").length,
      denied: sum((r) => r.denied),
    };
  });
  const pairs = problems.flatMap(({ board: b }, i) =>
    i % 2
      ? []
      : [
          {
            a: plan[i].id,
            b: plan[i + 1].id,
            title: b.company,
            service: b.service,
            change:
              b.blocked[0] !== b.blocked[1]
                ? "The desk took " +
                  code(b.blocked[1]) +
                  " instead of " +
                  code(b.blocked[0]) +
                  "."
                : "Job " +
                  plan[i].fixture.initial.deals[b.optOut[1] + 1].id +
                  " lost permission after release.",
            targets: [targets[i].net, targets[i + 1].net],
          },
        ],
  );
  return { models, pairs };
}
export type DeskStudy = ReturnType<typeof deskStudy>;
