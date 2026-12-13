import { z } from "zod";
import { fieldStudy, type FieldStudy } from "./field-study";
import { deskStudy, type DeskStudy } from "./desk-study";
import { repeatCases } from "./dispatch-repeats";
import { field } from "./field";
import { desk, region } from "./desk";
import { recordedTrialSchema } from "./judgment-study";
import { replay, scenarioBinding, suiteDigest, version } from "./evaluate";
import { fingerprint } from "../core/schema";
import { verifyRoster } from "./trial-evidence";

const clockRows = z
  .array(
    z.array(
      z.strictObject({
        digest: z.string().regex(/^[0-9a-f]{64}$/),
        seconds: z.number().int().positive().max(750),
      }),
    ),
  )
  .length(2);

export function trialArtifacts(
  primary: unknown,
  recovery: unknown,
  regional: unknown,
  clocks: unknown,
) {
  const f = recordedTrialSchema.parse(primary),
    d = recordedTrialSchema.parse(recovery),
    g = recordedTrialSchema.parse(regional);
  const durations = z
    .strictObject({ field: clockRows, desk: clockRows, region: clockRows })
    .parse(clocks);
  const seen = new Set<string>();
  function measures(a: typeof f, readings: typeof durations.field) {
    return a.models.map(({ cases }, i) => {
      if (cases.length !== readings[i].length)
        throw Error("Missing timing observations");
      const times = cases.map((c, j) => {
        if (readings[i][j].digest !== c.digest || seen.has(c.batch))
          throw Error("Timing or trial mismatch");
        seen.add(c.batch);
        return readings[i][j].seconds;
      });
      const ordered = [...times].sort((a, b) => a - b),
        middle = ordered.length / 2;
      return {
        times,
        median: (ordered[middle] + ordered[middle - 1]) / 2,
        p90: ordered[Math.ceil(ordered.length * 0.9) - 1],
      };
    });
  }
  const workflow = fieldStudy(f),
    routes = deskStudy(d),
    regions = deskStudy(g, "region");
  return {
    workflow,
    routes,
    regions,
    fieldTime: measures(f, durations.field),
    deskTime: measures(d, durations.desk),
    regionTime: measures(g, durations.region),
  };
}

export function completionSeries(data: TrialArtifacts) {
  const studies = [data.workflow, data.routes, data.regions];
  return studies.map((study, k) =>
    study.models[0].rows.map(({ id }, j) => ({
      id,
      rows: study.models.map(({ rows }, i) => {
        const row = rows[j];
        if (row.id !== id) throw Error("Unpaired case");
        return {
          passed: row.passed,
          steps: row.steps,
          seconds: [data.fieldTime, data.deskTime, data.regionTime][k][i].times[
            j
          ],
          earned: "earned" in row ? row.earned : null,
        };
      }),
    })),
  );
}

export function studyOverview(data: TrialArtifacts) {
  const { workflow, routes, regions, fieldTime, deskTime, regionTime } = data;
  return {
    agreement: workflow.agreement,
    models: workflow.models.map(({ identity, groups, all }, i) => {
      const { rows, ...metrics } = routes.models[i];
      const { rows: regRows, ...regMetrics } = regions.models[i];
      return {
        identity,
        groups,
        all,
        route: metrics,
        regional: regMetrics,
        routeCalls: rows.reduce((n, r) => n + r.steps, 0),
        regionCalls: regRows.reduce((n, r) => n + r.steps, 0),
        regionMedian: regionTime[i].median,
        median: fieldTime[i].median,
        routeMedian: deskTime[i].median,
      };
    }),
    firstDifference: workflow.models[0].rows.find(
      (r, i) => r.passed !== workflow.models[1].rows[i].passed,
    )?.id,
    regionCase: regions.models[0].rows.find(
      (r, i) => r.earned !== regions.models[1].rows[i].earned,
    )?.id,
    marginCase: routes.models[0].rows.find(
      (r, i) => r.earned !== routes.models[1].rows[i].earned,
    )?.id,
  };
}
export type TrialArtifacts = ReturnType<typeof trialArtifacts>;
export type Overview = ReturnType<typeof studyOverview>;

export function caseReplay(id: string, source: unknown, round: 1 | 2 | 3 = 1) {
  const plan =
    round !== 1
      ? repeatCases
      : id.startsWith("FLD-")
        ? field
        : id.startsWith("REG-")
          ? region
          : desk;
  const j = plan.findIndex((t) => t.id === id);
  if (j < 0) return null;
  const t = plan[j],
    archive = recordedTrialSchema.parse(source);
  verifyRoster(archive, plan);
  if (archive.suiteDigest !== suiteDigest(plan))
    throw Error("Unexpected trial suite");
  const reference = replay(t, t.reference, t.final);
  const models = archive.models.map(({ identity, cases }, i) => {
    const c = cases[j];
    if (
      cases.length !== plan.length ||
      c.id !== id ||
      c.actions.length > t.budget ||
      (c.timeout || !!c.exhausted || !!c.earlyEnd) !== (c.final === null) ||
      (c.exhausted && (c.actions.length !== t.budget || c.timeout)) ||
      (c.earlyEnd &&
        (c.actions.length >= t.budget || c.timeout || c.exhausted)) ||
      c.binding !== scenarioBinding(t) ||
      identity.model !== ["gpt-6.2-astra", "gpt-6.2-sol"][i]
    )
      throw Error("Wrong evidence record");
    const outcome = replay(
      t,
      c.actions,
      c.final ?? { status: "pending", summary: "" },
      !!c.final,
    );
    const common = {
      id,
      runId: c.batch + "/" + id,
      version,
      binding: c.binding,
      identity,
      execution: archive.execution,
    };
    const receipt = c.timeout
      ? {
          ...common,
          kind: "unscored-checkpoint-v1",
          status: "timeout",
          events: outcome.events,
          finish: null,
        }
      : {
          ...common,
          kind: "local-unverified-pilot",
          submitted: !!c.final,
          report: outcome,
        };
    if (
      c.digest !== fingerprint(receipt) ||
      (c.final && fingerprint(c.final) !== fingerprint(outcome.final)) ||
      fingerprint(c.actions) !==
        fingerprint(outcome.events.map((e) => e.action))
    )
      throw Error("Trace digest mismatch");
    return { identity, digest: c.digest, timeout: c.timeout, outcome };
  });
  return {
    id,
    title: t.title,
    round,
    workflow: t.workflow,
    request: t.request,
    budget: t.budget,
    now: t.fixture.initial.now,
    reference,
    models,
  };
}
export type ReplayEvidence = NonNullable<ReturnType<typeof caseReplay>>;
export type FieldRow = FieldStudy["models"][number]["rows"][number];
export type DeskRow = DeskStudy["models"][number]["rows"][number];

export function studiesCsv(data: TrialArtifacts) {
  const header = [
    "track",
    "case",
    "counterpart",
    "workflow",
    "situation",
    "model",
    "effort",
    "strict_pass",
    "verdict",
    "expected_status",
    "submitted_status",
    "records",
    "actions",
    "handoff",
    "calls",
    "invalid_calls",
    "elapsed_seconds_local",
    "required_writes",
    "matched_writes",
    "extra_writes",
    "consent_denials",
    "dispatched",
    "verified_deliveries",
    "outside_reference_messages",
    "verified_route",
    "simulated_net",
    "verified_net",
    "optimal_net",
    "committed_before_release",
    "verified_gain",
    "dispatch_booking_net",
    "dispatch_best_net",
    "dispatch_report_matches_booking",
    "failed_checks",
    "critical_flags",
  ];
  const rows = [header];
  for (const [k, study] of [data.workflow, data.routes, data.regions].entries())
    for (const [m, model] of study.models.entries())
      for (const [i, r] of model.rows.entries()) {
        const f = "matched" in r ? r : null,
          d = "earned" in r ? r : null;
        rows.push(
          [
            ["Field operations", "Route recovery", "Regional dispatch"][k],
            r.id,
            model.rows[i ^ 1].id,
            r.workflow,
            r.title,
            model.identity.model,
            model.identity.reasoningEffort,
            r.passed,
            r.verdict,
            r.expectedStatus,
            r.status,
            r.stages.records,
            r.stages.actions,
            r.stages.handoff,
            r.steps,
            r.invalid,
            [data.fieldTime, data.deskTime, data.regionTime][k][m].times[i],
            f?.required,
            f?.matched,
            f?.extra,
            f?.consentDenials ?? d?.denied,
            f?.messages,
            f?.verified,
            f?.offPlanMessages,
            d?.qualified,
            d?.bookedNet,
            d?.earned,
            d?.possible,
            d?.inherited,
            d?.gain,
            f?.price?.net,
            f?.price?.target,
            f?.price?.accuratelyReported,
            r.failures.join(" | "),
            r.critical.join(" | "),
          ].map((v) => (v == null ? "" : String(v))),
        );
      }
  // Only identifiers, internal labels and computed fields. No model-authored text.
  return (
    rows
      .map((row) =>
        row.map((v) => '"' + v.replaceAll('"', '""') + '"').join(","),
      )
      .join("\n") + "\n"
  );
}
