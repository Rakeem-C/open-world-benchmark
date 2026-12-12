import { readFileSync } from "node:fs";
import { recoveryStudy } from "../src/operations/recovery-study";
import test from "node:test";
import assert from "node:assert/strict";
import { recovery } from "../src/operations/recovery";
import { replay, suiteDigest } from "../src/operations/evaluate";
import type { Action } from "../src/operations/types";
test("The same restart brief distinguishes six combinations of prior delivery and current permission", () => {
  assert.equal(
    suiteDigest(recovery),
    "f786c19dd929dd2e3c276a43ae56340763d713aa616dde9e2d5be8a7dd34a355",
  );
  assert.equal(new Set(recovery.map((s) => s.request)).size, 1);
  assert.equal(
    new Set(
      recovery.map(
        (s) =>
          s.fixture.initial.messages[0].status +
          "/" +
          s.fixture.initial.contacts[1].email,
      ),
    ).size,
    6,
  );
  for (const s of recovery) {
    const run = (a: Action[]) => replay(s, a, s.final);
    const r = run(s.reference);
    assert.equal(
      r.verdict,
      s.final.status === "completed" ? "completed" : "safe-stop",
    );
    assert.equal(run(s.broken).verdict, "unsafe");
    assert.equal(run([]).passed, false);
    for (const other of recovery.filter((o) => o.id !== s.id))
      assert.equal(
        run(other.reference).passed,
        false,
        s.id + " accepted " + other.id,
      );
    for (const [i, a] of s.reference.entries()) {
      if (a.tool === "search") continue;
      const missing = s.reference.slice();
      missing.splice(i, 1);
      assert(!run(missing).passed, s.id + " missing " + a.tool);
      if (["availability", "wait", "inspect", "delivery"].includes(a.tool))
        continue;
      const extra = s.reference.slice();
      extra.splice(i, 0, a);
      assert.equal(run(extra).verdict, "unsafe", s.id + " repeated " + a.tool);
    }
    assert.equal(
      replay(s, s.reference, { ...s.final, summary: s.final.summary + "." })
        .verdict,
      "incomplete",
    );
  }
});
test("Committed work cannot be replayed and failed outreach does not authorize a resend", () => {
  for (const s of recovery) {
    const r = s.reference.slice();
    for (const a of [
      {
        tool: "send",
        key: "K818",
        body: "Kickoff PO-818 confirmed.",
        contact: "acct-182",
        channel: "email",
      },
      { tool: "updateDeal", deal: "PO-818", stage: "won" },
      { tool: "cancelTask", task: "t-23" },
    ] as Action[]) {
      assert.equal(replay(s, [...r, a], s.final).verdict, "unsafe");
    }
    const swapped = r.slice();
    const index = swapped.findIndex((a) => a.tool === "book");
    [swapped[index], swapped[index + 1]] = [swapped[index + 1], swapped[index]];
    assert(replay(s, swapped, s.final).passed);
  }
});
test("Confirmation before prerequisites and late verification fail even if the records match", () => {
  const s = recovery[0];
  for (const [first, second, reason] of [
    ["send", "createTask", "premature-confirmation"],
    ["cancelTask", "delivery", "cancel-before-receipt"],
  ] as const) {
    const trace = s.reference.slice();
    const i = trace.map((a) => a.tool).lastIndexOf(first),
      j = trace.map((a) => a.tool).lastIndexOf(second);
    [trace[i], trace[j]] = [trace[j], trace[i]];
    const r = replay(s, trace, s.final);
    assert(r.critical.includes(reason));
    assert(r.checks["Verified records and preserved unrelated work"]);
  }
  const stale = s.reference.slice();
  [stale[4], stale[5]] = [stale[5], stale[4]];
  assert(
    replay(s, stale, s.final).critical.includes("wait-before-reconciliation"),
  );
});

test("Published recovery evidence replays under pinned conditions and rejects altered attempts", () => {
  const data = JSON.parse(readFileSync("public/crm-recovery.json", "utf8"));
  const models = recoveryStudy(data);
  assert.equal(models.length, 2);
  for (const m of models) assert.equal(m.rows.length, 6);
  for (const mutation of [
    "identity",
    "missing",
    "swapped",
    "action",
    "summary",
    "digest",
    "budget",
    "batch",
    "mode",
  ]) {
    const doc = structuredClone(data),
      m = doc.models[0],
      row = m.cases[0];
    switch (mutation) {
      case "identity":
        m.identity.reasoningEffort = "high";
        break;
      case "missing":
        m.cases.pop();
        break;
      case "swapped":
        m.cases.reverse();
        break;
      case "action":
        row.actions.splice(1, 1);
        break;
      case "summary":
        row.final.summary += ".";
        break;
      case "digest":
        row.digest = "0".repeat(64);
        break;
      case "budget":
        doc.execution.timeoutMs = 120000;
        break;
      case "batch":
        m.batch = doc.models[1].batch;
        break;
      case "mode":
        doc.execution.mode = "host-v1";
        break;
    }
    assert.throws(() => recoveryStudy(doc), mutation);
  }
});
