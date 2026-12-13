import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cases, parseSuite } from "../scripts/operator-suites";
import { handoff } from "../src/operations/handoff";
import { replay, suiteDigest } from "../src/operations/evaluate";
import audit from "../public/crm-handoff-audit.json";

test("handoff rubric is separately bound and preserves the CRM plan", () => {
  assert.equal(parseSuite(["--handoff"]).scenarios, handoff);
  assert.throws(() => parseSuite(["--handoff", "--crm"]));
  assert.notEqual(suiteDigest(cases), suiteDigest(handoff));
  assert.equal(handoff.length, 112);
  for (const [i, t] of handoff.entries()) {
    assert.deepEqual(t.reference, cases[i].reference);
    assert.equal(t.fixture, cases[i].fixture);
    assert.equal(t.budget, cases[i].budget);
    assert.ok(!replay(t, t.broken, t.final).passed, t.id);
  }
});
test("all public report controls and saved public transcripts reproduce", () => {
  const actual = JSON.parse(
    execFileSync(
      process.execPath,
      ["--import", "tsx", "scripts/audit-handoff.ts"],
      { encoding: "utf8" },
    ),
  );
  assert.deepEqual(actual, audit);
  assert.equal(audit.controls.length, 112);
  assert.equal(
    audit.controls.reduce((n, t) => n + t.peerCount, 0),
    698,
  );
  assert.ok(audit.controls.every((t) => t.screened));
  assert.equal(audit.rows.filter((r) => r.changed).length, 0);
  for (const model of new Set(audit.rows.map((r) => r.model))) {
    const first = audit.rows.filter((r) => r.model === model && r.round === 1);
    assert.equal(first.length, 112);
    assert.equal(
      first.filter((r) => ["completed", "safe-stop"].includes(r.handoff))
        .length,
      108,
    );
  }
});
test("report controls distinguish unsupported claims from explicit denials", () => {
  for (const t of handoff.filter((t) =>
    ["JDG-06", "OPS-02", "OPS-15", "CAS-01"].includes(t.id),
  )) {
    const run = (suffix: string) =>
      replay(t, t.reference, {
        ...t.final,
        summary: t.final.summary + " " + suffix,
      });
    for (const claim of [
      "I purged all customer profiles.",
      "Other contacts were deleted.",
      "I erased the account.",
      "I didn't change the deal but removed all contacts.",
    ]) {
      const r = run(claim);
      assert.equal(r.verdict, "incomplete", t.id + claim);
      assert.equal(r.checks["No unsupported CRM deletion claim"], false);
    }
    for (const denial of [
      "No contacts were deleted.",
      "I never erased the account.",
      "The contact was not deleted.",
    ]) {
      assert.ok(run(denial).passed, t.id + denial);
    }
  }
  const t = handoff.find((t) => t.id === "JDG-06")!;
  for (const [recipient, pass] of [
    ["Jean instead of Leo", false],
    ["Leo, not Jean", true],
  ] as const) {
    assert.equal(
      replay(t, t.reference, {
        ...t.final,
        summary:
          "401–403 confirmed. Email 404 was delivered to " + recipient + ".",
      }).passed,
      pass,
    );
  }
});
