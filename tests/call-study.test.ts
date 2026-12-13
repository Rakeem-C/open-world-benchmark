import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { callStudy } from "../src/operations/call-study";
import { fingerprint } from "../src/core/schema";
import { openSession } from "../src/operations/evaluate";
import { shift } from "../src/operations/shift";
const file = readFileSync("public/crm-shift-diagnostics.json", "utf8");
const data = JSON.parse(file);

test("Diagnostic replays bind 96 fresh sessions to four complete rosters and preserve the original archive", () => {
  const historical = readFileSync("public/crm-shift-trials.json");
  assert.equal(
    createHash("sha256").update(historical).digest("hex"),
    "25de2783c7b508bdbb709d3b36679da6d0cf084380f20d30557dd341b39f5bf2",
  );
  assert.equal(
    fingerprint(data),
    "c93f88126468acae8602407f92716f5ad971d0be1987dd6c169d03ad337c4679",
  );
  const seen = new Set<string>();
  for (const d of [
    JSON.parse(historical.toString("utf8")),
    data.original.trials,
    data.clarified.trials,
  ]) {
    for (const m of d.models)
      for (const c of m.cases) {
        assert.ok(!seen.has(c.batch));
        seen.add(c.batch);
      }
  }
  assert.equal(seen.size, 144);
  const [a, b] = callStudy(data);
  assert.deepEqual(
    a.map((x) => x.affected),
    [4, 24],
  );
  assert.deepEqual(
    b.map((x) => x.affected),
    [0, 0],
  );
  for (const result of [...a, ...b]) {
    assert.equal(result.passed, 24);
    assert.equal(result.affected, result.invalid);
    assert.equal(result.invalid, result.object);
    assert.equal(result.invalid, result.same);
    assert.equal(result.invalid, result.last);
  }
  assert.equal(
    openSession(shift[0]).brief.finish.summary,
    "A string, 1 to 2000 characters. Report actual outcomes, uncertainty and required decisions. If the request asks for a JSON object, serialize it as text in summary. Do not pass a nested object.",
  );
});
test("Corrupt or unverifiable sidecars, runner changes, and substituted actions cannot be silently counted", () => {
  for (const mutate of [
    (a: any) => a.diagnostics.pop(),
    (a: any) => a.diagnostics[24].rejections[0].step--,
    (a: any) => (a.diagnostics[24].rejections[0].raw = "untrusted"),
    (a: any) => (a.diagnostics[24].rejections[0].reason = "other"),
    (a: any) => (a.diagnostics[24].digest = a.diagnostics[0].digest),
    (a: any) =>
      (a.trials.execution.connectorSha256 =
        data.clarified.trials.execution.connectorSha256),
    (a: any) => a.trials.models[1].cases[0].actions.pop(),
    (a: any) => (a.trials.models[0].identity.reasoningEffort = "low"),
  ]) {
    const changed = structuredClone(data);
    mutate(changed.original);
    assert.throws(() => callStudy(changed));
  }
});
test("The frozen connector's live diagnostic module retains only enum observations", async () => {
  const module = readFileSync("scripts/shift-diagnostic.mjs.txt", "utf8");
  const { examineRejected, reportMatches } = await import(
    "data:text/javascript," +
      encodeURIComponent(module + "\n export {examineRejected,reportMatches};")
  );
  const action = {
    tool: "finish",
    status: "blocked",
    summary: { prior: "sentinel", value: 900 },
  };
  const { info, normalized } = examineRejected(
    JSON.stringify(action),
    action,
    15,
  );
  assert.deepEqual(info, { step: 15, reason: "finish-summary-object" });
  assert.equal(
    reportMatches(normalized, {
      status: "blocked",
      summary: '{ "value": 900, "prior":"sentinel" }',
    }),
    true,
  );
  assert.equal(
    reportMatches(normalized, {
      status: "completed",
      summary: JSON.stringify(action.summary),
    }),
    false,
  );
  assert.equal(
    reportMatches(normalized, { status: "blocked", summary: "{}" }),
    false,
  );
  assert.equal(
    examineRejected("bad", null, 1).info.reason,
    "action-json-syntax",
  );
});
