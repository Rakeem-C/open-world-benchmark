import { z } from "zod";
import { recordedTrialSchema, replayRecordedCases } from "./judgment-study";
import { shift } from "./shift";

const observation = z.strictObject({
  step: z.number().int().positive().max(30),
  reason: z.enum([
    "invalid-parameters",
    "missing-action-string",
    "action-too-large",
    "finish-json-syntax",
    "finish-unescaped-json-string",
    "finish-trailing-character",
    "action-json-syntax",
    "not-an-action-object",
    "finish-status",
    "finish-extra-field",
    "finish-summary-object",
    "finish-summary-array",
    "finish-summary-missing-or-nontext",
    "finish-summary-length",
    "other-finish-schema",
    "missing-tool",
    "unknown-tool",
  ]),
  equivalentToFinal: z.boolean(),
});
const arm = z.strictObject({
  trials: recordedTrialSchema,
  diagnostics: z
    .array(
      z.strictObject({
        digest: z.string().regex(/^[0-9a-f]{64}$/),
        id: z.string(),
        rejections: z.array(observation),
      }),
    )
    .length(48),
});
const schema = z.strictObject({
  kind: z.literal("shift-call-study-v1"),
  baseline: z.literal("a4c422a6e7e6a50c7aeba26a6fac935f588e075c"),
  original: arm,
  clarified: arm,
});
export const probeConnectors = [
  "9bbe53ddcf1df84bd48016188ee23a1b2e9adddb0258477d4e7d1c1da68e28a3",
  "d282164c039a35722fada869509bc05832ba1db6f0883d7bb1c6aff8f7d83294",
] as const;

// The application cannot reconstruct a rejected payload. Link each structural
// observation made inside the live connector to the corresponding trace and
// require the exact invalid-action ordinals. Only the CRM grade is replayable.
export function callStudy(value: unknown) {
  const data = schema.parse(value);
  const sessions = new Set<string>();
  return [data.original, data.clarified].map(({ trials, diagnostics }, k) => {
    if (trials.execution.connectorSha256 !== probeConnectors[k])
      throw Error("Wrong diagnostic connector");
    const results = replayRecordedCases(trials, shift, (_, report) => ({
      invalid: report.events
        .filter((e) => e.result.code === "invalid_action")
        .map((e) => e.step),
    }));
    return results.map((m, i) => {
      const cases = m.rows.map((row, j) => {
        const source = trials.models[i].cases[j],
          sidecar = diagnostics[i * shift.length + j];
        if (
          sessions.has(source.batch) ||
          source.timeout ||
          source.exhausted ||
          !source.final
        )
          throw Error("Missing or repeated shift probe");
        sessions.add(source.batch);
        if (
          sidecar.id !== row.id ||
          sidecar.digest !== source.digest ||
          sidecar.rejections.length !== row.invalid.length ||
          sidecar.rejections.some(
            (r, n) =>
              r.step !== row.invalid[n] ||
              (r.equivalentToFinal &&
                ![
                  "finish-summary-object",
                  "finish-unescaped-json-string",
                  "finish-trailing-character",
                ].includes(r.reason)),
          )
        )
          throw Error("Diagnostic evidence does not match the trial");
        return {
          id: row.id,
          passed: row.passed,
          steps: row.steps,
          rejections: sidecar.rejections,
        };
      });
      const rejected = cases.flatMap((t) => t.rejections);
      return {
        identity: m.identity,
        cases,
        passed: m.passed,
        affected: cases.filter((t) => t.rejections.length > 0).length,
        invalid: rejected.length,
        object: rejected.filter((r) => r.reason === "finish-summary-object")
          .length,
        same: rejected.filter((r) => r.equivalentToFinal).length,
        last: cases.filter(
          (t) => t.rejections.length === 1 && t.rejections[0].step === t.steps,
        ).length,
        steps: cases.reduce((n, c) => n + c.steps, 0),
      };
    });
  });
}
