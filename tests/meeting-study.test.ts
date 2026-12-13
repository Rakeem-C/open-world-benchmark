import test from "node:test";
import assert from "node:assert/strict";
import data from "../public/crm-meeting.json";
import { meetingStudy } from "../src/operations/meeting-study";
test("post-call evidence replays every recorded step and rejects edited exports or missing actions", () => {
  const rows = meetingStudy(data);
  for (const m of rows) {
    assert.equal(m.passed, 8);
    assert.equal(m.rows.filter((r) => r.verdict === "safe-stop").length, 3);
    assert.ok(m.rows.every((r) => r.records && r.exportOk));
  }
  const changed = structuredClone(data);
  changed.models[0].cases[0].final.summary += " changed";
  assert.throws(() => meetingStudy(changed), /Receipt mismatch/);
  const truncated = structuredClone(data);
  truncated.models[1].cases[3].actions.pop();
  assert.throws(() => meetingStudy(truncated), /Receipt mismatch/);
});
