export function pareto<
  T extends { id: string; score: number; resource: number | null },
>(points: T[]): string[] {
  const valid = points.filter(
    (p) =>
      p.resource !== null &&
      Number.isFinite(p.resource) &&
      p.resource >= 0 &&
      Number.isFinite(p.score),
  );
  return valid
    .filter(
      (p) =>
        !valid.some(
          (q) =>
            q.score >= p.score &&
            q.resource! <= p.resource! &&
            (q.score > p.score || q.resource! < p.resource!),
        ),
    )
    .map((p) => p.id);
}
