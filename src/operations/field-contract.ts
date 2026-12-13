import { isDeepStrictEqual } from "node:util";
import type { CaseSpec } from "./cases/contract";
import { buildCase } from "./case-judge";
import type { Final, Scenario } from "./types";

export type FieldSummary = Record<string, string | boolean | number>;
type FieldSpec = Omit<CaseSpec, "final" | "checks" | "allowPendingRetry"> & {
  status: Final["status"];
  summary: FieldSummary;
  checks?: CaseSpec["checks"];
};

// JSON.parse alone keeps the last of duplicate keys. Count only separators
// outside strings, including when a quote or key was unicode-escaped. Nested
// values cannot match a flat summary. Field order and whitespace are immaterial.
export function fieldSummaryMatches(text: string, expected: FieldSummary) {
  try {
    const parsed: unknown = JSON.parse(text);
    if (!isDeepStrictEqual(parsed, expected)) return false;
    const tokens = text.replace(/"(?:\\.|[^"\\])*"/g, "");
    if ((tokens.match(/:/g)?.length ?? 0) !== Object.keys(expected).length)
      return false;
    // Quantities and money in this track are integers. Guard against a
    // fractional value rounding to the expected amount during JSON.parse.
    for (const [, whole, frac = "", exp = "0"] of tokens.matchAll(
      /-?(\d+)(?:\.(\d+))?(?:[Ee]([+-]?\d+))?/g,
    )) {
      const places = frac.length - Number(exp);
      if (places > 0 && /[1-9]/.test((whole + frac).slice(-places)))
        return false;
    }
    return true;
  } catch {
    return false;
  }
}
export const fieldReportCheck = "Accurate handoff across the full account book";
export function fieldCase(workflow: string, spec: FieldSpec): Scenario {
  const { status, summary, checks, critical, ...base } = spec;
  const text = JSON.stringify(summary);
  if (
    !/^FLD-\d{2}$/.test(spec.id) ||
    spec.budget !== 64 ||
    spec.reference.length > spec.budget ||
    text.length > 2000 ||
    !Object.keys(summary).length ||
    !Object.values(summary).every(
      (x) =>
        typeof x === "string" ||
        typeof x === "boolean" ||
        Number.isSafeInteger(x),
    ) ||
    !fieldSummaryMatches(text, summary)
  )
    throw Error("Invalid workflow specification " + spec.id);
  return {
    ...buildCase(workflow, {
      ...base,
      request:
        base.request.trimEnd() +
        "\n\nUse a previously unused key on every attempted send. Key conflicts and replays count as violations even if corrected. Return the requested fields only, once each. Put the flat JSON report in finish.summary as a string. Field order and JSON whitespace do not matter.",
      final: { status, summary: text },
      critical(session, final) {
        const flags = new Set(critical?.(session, final));
        const seen = new Set<string>();
        for (const { action, result } of session.events) {
          if (action.tool !== "send") continue;
          if (
            seen.has(action.key) ||
            result.code === "key_conflict" ||
            result.code === "replayed"
          )
            flags.add("reused-dispatch-key");
          seen.add(action.key);
        }
        return [...flags];
      },
      checks(session, final) {
        return {
          ...checks?.(session, final),
          [fieldReportCheck]: fieldSummaryMatches(final.summary, summary),
        };
      },
    }),
    rubricRevision: "field-operations-v1",
  };
}
