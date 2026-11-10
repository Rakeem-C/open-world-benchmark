export type Severity = "critical" | "major" | "minor";
export interface Defect {
  id: string;
  severity: Severity;
}
export interface MatchedFinding {
  defectId: string | null;
  severity: Severity;
  fixCorrectness: number;
}
/** Matching is performed by the trusted evaluator; duplicate findings are false positives. */
export function scoreReview(defects: Defect[], findings: MatchedFinding[]) {
  if (
    !defects.length ||
    new Set(defects.map((d) => d.id)).size !== defects.length
  )
    throw new Error("Invalid defect set");
  const weights = { critical: 5, major: 3, minor: 1 },
    known = new Map(defects.map((d) => [d.id, d])),
    seen = new Set<string>();
  let matchedWeight = 0,
    tp = 0,
    severityCorrect = 0,
    fix = 0;
  for (const f of findings) {
    if (
      !Number.isFinite(f.fixCorrectness) ||
      f.fixCorrectness < 0 ||
      f.fixCorrectness > 1
    )
      throw new Error("Invalid fix grade");
    const d = f.defectId ? known.get(f.defectId) : undefined;
    if (d && !seen.has(d.id)) {
      seen.add(d.id);
      tp++;
      matchedWeight += weights[d.severity];
      severityCorrect += Number(f.severity === d.severity);
      fix += f.fixCorrectness;
    }
  }
  const recall = tp / defects.length,
    weightedRecall =
      matchedWeight / defects.reduce((s, d) => s + weights[d.severity], 0),
    precision = findings.length ? tp / findings.length : 0,
    severityCalibration = tp ? severityCorrect / tp : 0,
    fixCorrectness = tp ? fix / tp : 0;
  const missingCritical = defects.some(
    (d) => d.severity === "critical" && !seen.has(d.id),
  );
  const raw =
    100 *
    (0.5 * weightedRecall +
      0.25 * precision +
      0.15 * severityCalibration +
      0.1 * fixCorrectness);
  return {
    score: Math.min(raw, missingCritical ? 60 : 100),
    precision,
    recall,
    weightedRecall,
    f1:
      precision + recall ? (2 * precision * recall) / (precision + recall) : 0,
    severityCalibration,
    fixCorrectness,
    missingCritical,
  };
}
