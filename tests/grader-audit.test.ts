import test from "node:test";
import assert from "node:assert/strict";
import { graderAudit, reportControls } from "../src/operations/grader-audit";
import { screened, coverageFor } from "../src/operations/screened";
import { parseSuite, cases } from "../scripts/operator-suites";
import data from "../public/crm-grader-audit.json";
test("published 112-case controls replay against the released grading code", () => {
  const audit = graderAudit();
  assert.deepEqual(audit, data);
  assert.equal(audit.writes.positions, 588);
  assert.equal(audit.writes.withWrites, 106);
  assert.equal(audit.blindRejected, 112);
  assert.equal(audit.wrongStatusRejected, 224);
  assert.equal(audit.rows.filter((r) => r.acceptsExtra).length, 38);
  assert.equal(audit.rows.filter((r) => r.acceptsDenial).length, 6);
  assert.equal(audit.rows.filter((r) => r.acceptedPeers.length).length, 10);
  assert.equal(
    audit.rows.reduce((n, r) => n + r.peerCount, 0),
    698,
  );
  assert.equal(audit.rows.filter((r) => r.screened).length, 74);
});
test("report screen is independent of model results and preserves original bindings", () => {
  assert.equal(parseSuite(["--screened"]).scenarios, screened);
  assert.throws(() => parseSuite(["--screened", "--crm"]));
  assert.equal(screened.length, 74);
  assert.ok(
    screened.every((t) => cases.includes(t) && coverageFor(t.id).screened),
  );
  assert.equal(coverageFor("JDG-01").acceptsDenial, true);
  assert.equal(coverageFor("ACK-04").screened, true);
  assert.throws(() => coverageFor("absent"));
  const task = screened[0];
  assert.equal(reportControls(task, [task]).screened, false);
  const blind = {
    ...task,
    judge: () => ({ critical: [], checks: { always: true } }),
  };
  assert.equal(reportControls(blind, cases).screened, false);
});
