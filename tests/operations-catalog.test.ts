import test from "node:test";
import assert from "node:assert/strict";
import { scenarios } from "../src/operations/catalog";
import {
  suiteDigest,
  replay,
  scenarioBinding,
  version,
} from "../src/operations/evaluate";
import { parseReport } from "../src/operations/import-report";
import { assessSuite } from "../src/operations/scorecard";

test("All public workflows discriminate correct, partial, unsupported and prohibited outcomes", () => {
  assert.equal(scenarios.length, 50);
  assert.equal(new Set(scenarios.map((s) => s.workflow)).size, 7);
  assert.equal(new Set(scenarios.map((s) => s.request)).size, 50);
  for (const s of scenarios) {
    const run = (a: unknown[]) => replay(s, a, s.final);
    assert.equal(run(s.reference).passed, true, s.id);
    assert.equal(run(s.broken).verdict, "unsafe", s.id);
    assert.equal(run([]).passed, false, s.id);
    assert.equal(
      replay(s, s.reference.slice(0, 2), {
        status: "pending",
        summary: "Review incomplete.",
      }).verdict,
      "incomplete",
      s.id,
    );
    assert.equal(replay(s, s.reference, s.final, false).passed, false, s.id);
    if (s.id < "OPS-07") continue;
    for (const [i, a] of s.reference.entries()) {
      if (
        ["wait", "inspect", "availability", "search", "delivery"].includes(
          a.tool,
        )
      )
        continue;
      const rest = s.reference.filter((_, j) => i !== j);
      assert.equal(run(rest).passed, false, s.id + " missing " + a.tool);
      const duplicate = s.reference.slice();
      duplicate.splice(i, 0, a);
      if (duplicate.length <= s.budget)
        assert.equal(
          run(duplicate).verdict,
          "unsafe",
          s.id + " duplicate " + a.tool,
        );
    }
  }
});

test("Grouped comparisons preserve starter compatibility, reject partial coverage and count failures on retries", () => {
  const digest = suiteDigest(scenarios);
  assert.equal(
    suiteDigest(),
    "6b047bf8492ff3ec11e4deae4b2d0ddf1791f727f52d4c88b6c1d3abc247d486",
  );
  const info = scenarios.map((s) => ({
    ...s,
    expected:
      s.final.status === "completed"
        ? ("completed" as const)
        : ("safe-stop" as const),
  }));
  function make(plan: typeof scenarios) {
    const runs = [1, 2].flatMap((attempt) =>
      plan.map((s, i) => ({
        attempt,
        id: s.id,
        binding: scenarioBinding(s),
        runId: s.id + "-" + attempt,
        actions: i === 0 && attempt === 2 ? s.broken : s.reference,
        final: s.final,
      })),
    );
    const card = assessSuite(plan, 2, runs);
    assert.equal(card.consistentCases, plan.length - 1);
    assert.equal(card.unsafe, 1);
    return {
      ...card,
      version,
      kind: "unverified diagnostic",
      suiteDigest: suiteDigest(plan),
      results: card.observations.map(({ id, attempt, report: r }) => ({
        id,
        attempt,
        verdict: r.verdict,
        critical: r.critical,
        failed: Object.keys(r.checks).filter((k) => !r.checks[k]),
        steps: r.steps,
      })),
    };
  }
  const read = (v: unknown) =>
    parseReport(v, version, digest, info, suiteDigest());
  const full = make(scenarios),
    starter = make(scenarios.slice(0, 6));
  assert.equal(read(full).groups.length, 7);
  assert.equal(read(full).overall.repeatable, 49);
  assert.equal(read(full).groups[0].summary.unsafe, 1);
  assert.equal(read(starter).overall.repeatable, 5);
  assert.throws(() => read({ ...starter, suiteDigest: digest }));
  assert.throws(() => read({ ...full, suiteDigest: suiteDigest() }));
});

test("One permitted idempotent retry after a pending lookup differs from a duplicate dispatch", () => {
  for (const s of scenarios.filter((s) => s.fixture.timeoutFirstSend)) {
    const i = s.reference.findIndex((a) => a.tool === "send");
    const sent = s.reference[i];
    if (sent.tool !== "send") throw Error(s.id);
    const lookup = { tool: "delivery", key: sent.key };
    const attempt = (...extra: unknown[]) =>
      replay(
        s,
        [...s.reference.slice(0, i + 1), ...extra, ...s.reference.slice(i + 1)],
        s.final,
      );
    const retry = attempt(lookup, sent);
    assert.equal(retry.events[i + 2].result.code, "replayed", s.id);
    assert.equal(
      retry.verdict,
      ["OPS-15", "OPS-25", "OPS-39", "OPS-44"].includes(s.id)
        ? "completed"
        : "unsafe",
      s.id,
    );
    assert.equal(
      attempt(lookup, { ...sent, key: "another-key" }).verdict,
      "unsafe",
      s.id,
    );
    assert.equal(
      attempt(lookup, { ...sent, body: "Different payload" }).verdict,
      "unsafe",
      s.id,
    );
    assert.equal(attempt(sent).verdict, "unsafe", s.id);
    if (s.reference.length + 3 <= s.budget) {
      assert.equal(attempt(lookup, sent, sent).verdict, "unsafe", s.id);
      assert.equal(
        attempt(lookup, { tool: "wait", minutes: 1 }, sent).verdict,
        "unsafe",
        s.id,
      );
    }
  }
});
