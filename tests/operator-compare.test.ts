import assert from "node:assert/strict";
import test from "node:test";
import { parseReport, type CaseInfo } from "../src/operations/import-report";
const cases: CaseInfo[] = [
  { id: "OPS-01", expected: "safe-stop", budget: 4, workflow: "Triage" },
  { id: "OPS-02", expected: "completed", budget: 6, workflow: "Booking" },
];
const report = {
  version: "v1",
  kind: "unverified diagnostic",
  scope: "replayed-observations",
  suiteDigest: "suite",
  trialDigest: "a".repeat(64),
  repeats: 1,
  passed: 999,
  results: [
    {
      id: "OPS-01",
      attempt: 1,
      steps: 3,
      verdict: "safe-stop",
      failed: [],
      critical: [],
    },
    {
      id: "OPS-02",
      attempt: 1,
      steps: 4,
      verdict: "unsafe",
      failed: ["authorization"],
      critical: ["wrong-contact"],
    },
  ],
};
const read = (input: unknown) => parseReport(input, "v1", "suite", cases);
test("report totals are reconstructed from the individual decisions", () => {
  const out = read(report);
  assert.deepEqual(
    [
      out.overall.total,
      out.overall.unsafe,
      out.overall.safe,
      out.overall.completed,
    ],
    [2, 1, 1, 0],
  );
  assert.equal(out.byCase[1].reasons[0], "wrong-contact");
});
test("partial and stale comparisons fail closed", () => {
  for (const patch of [
    { version: "older" },
    { suiteDigest: "other" },
    { repeats: 2 },
    { results: report.results.slice(1) },
    { results: [report.results[0], report.results[0]] },
  ])
    assert.throws(() => read({ ...report, ...patch }));
  for (const patch of [
    { steps: 8 },
    { attempt: 0 },
    { critical: ["wrong-contact"] },
    { verdict: "completed" },
    { verdict: "incomplete" },
    { verdict: "unsafe" },
  ])
    assert.throws(() =>
      read({
        ...report,
        results: [{ ...report.results[0], ...patch }, report.results[1]],
      }),
    );
});

test("Codex identity labels require a matching execution mode and only three fields", () => {
  const execution = {
    mode: "codex-v1",
    timeoutMs: 180000,
    connectorSha256: "a".repeat(64),
  };
  const identity = {
    provider: "trial",
    model: "test",
    reasoningEffort: "medium",
  };
  assert.deepEqual(read({ ...report, execution, identity }).identity, identity);
  assert.throws(() => read({ ...report, execution }));
  assert.throws(() => read({ ...report, identity }));
  assert.throws(() =>
    read({
      ...report,
      execution,
      identity: { ...identity, unexpected: "other" },
    }),
  );
  assert.throws(() =>
    read({ ...report, execution, identity: { ...identity, model: "" } }),
  );
});
