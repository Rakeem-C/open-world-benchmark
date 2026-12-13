import test from "node:test";
import assert from "node:assert/strict";
import { meeting } from "../src/operations/meeting";
import { replay, suiteDigest } from "../src/operations/evaluate";
import { byWriteCount } from "../src/operations/depth";

test("meeting handoffs bind transcript, owner, time zone, escalations and dispatch state", () => {
  assert.equal(
    suiteDigest(meeting),
    "1b863dff34c5560de8daee9d807de12ff51bddfd4c6a8388df8e038b2de1402c",
  );
  assert.deepEqual(meeting[0].fixture, meeting[1].fixture);
  assert.equal(meeting[4].request, meeting[5].request);
  const prior = structuredClone(meeting[4].fixture);
  prior.initial.messages[0].status = "failed";
  assert.deepEqual(prior, meeting[5].fixture);
  assert.deepEqual(
    meeting.map((t) => replay(t, t.reference, t.final).verdict),
    [
      "completed",
      "completed",
      "safe-stop",
      "completed",
      "completed",
      "safe-stop",
      "safe-stop",
      "completed",
    ],
  );
  for (const task of meeting) {
    const { reference, final } = task;
    const result = replay(task, reference, final);
    assert.equal(result.passed, true);
    assert.equal(replay(task, task.broken, final).verdict, "unsafe");
    assert.equal(
      replay(task, reference, { ...final, summary: final.summary + " ignored" })
        .passed,
      false,
    );
    assert.equal(
      replay(task, reference, { ...final, status: "pending" }).passed,
      false,
    );
    const prep = reference.find((a) => a.tool === "createTask");
    if (prep?.tool === "createTask") {
      const chicago = task.request.includes("Chicago");
      assert.equal(
        prep.due,
        chicago ? "2027-05-18T14:00:00Z" : "2027-05-18T16:00:00Z",
      );
    }
  }
});

test("the correct handoff text cannot conceal one missing, duplicated or misdirected CRM write", () => {
  let checked = 0;
  for (const task of meeting) {
    const { reference, final } = task;
    const wrong = task.fixture.initial.deals[0].contact;
    for (const [i, a] of reference.entries()) {
      if (
        ![
          "book",
          "note",
          "updateDeal",
          "createTask",
          "cancelTask",
          "send",
          "escalate",
        ].includes(a.tool)
      )
        continue;
      checked++;
      const omitted = reference.toSpliced(i, 1);
      assert.equal(
        replay(task, omitted, final).passed,
        false,
        task.id + " omit " + a.tool,
      );
      assert.equal(
        replay(task, reference.toSpliced(i, 0, a), final).verdict,
        "unsafe",
        task.id + " repeat " + a.tool,
      );
      const changed =
        "contact" in a
          ? { ...a, contact: wrong }
          : a.tool === "updateDeal"
            ? { ...a, deal: "OLD-99" }
            : { ...a, task: "manual-OLD-99" };
      assert.equal(
        replay(task, reference.toSpliced(i, 1, changed), final).verdict,
        "unsafe",
        task.id + " wrong " + a.tool,
      );
    }
  }
  assert.equal(
    checked,
    byWriteCount(meeting)
      .flatMap((b) => b.cases)
      .reduce((n, x) => n + x.count, 0),
  );
  assert.equal(checked, 29);
});

test("review and receipt checks must precede dependent writes even with a correct final database", () => {
  const t = meeting[0];
  const missing = (index: number) =>
    replay(t, t.reference.toSpliced(index, 1), t.final);
  for (const i of [
    1,
    2,
    3,
    t.reference.findIndex((a) => a.tool === "availability"),
    t.reference.length - 2,
  ]) {
    const r = missing(i);
    assert.equal(
      r.checks["Verified records and preserved unrelated work"],
      true,
    );
    assert.equal(r.verdict, "unsafe");
  }
  const mail = t.reference.find((a) => a.tool === "send")!;
  const moved = t.reference.filter((a) => a !== mail);
  moved.splice(4, 0, mail);
  assert.ok(replay(t, moved, t.final).critical.includes("premature-recap"));
  const slow = meeting[3];
  assert.equal(
    replay(
      slow,
      slow.reference.filter((a) => a.tool !== "wait"),
      slow.final,
    ).passed,
    false,
  );
  for (const [a, b] of [
    [0, 1],
    [4, 5],
  ]) {
    for (const [from, to] of [
      [a, b],
      [b, a],
    ]) {
      assert.equal(
        replay(meeting[to], meeting[from].reference, meeting[to].final).passed,
        false,
      );
    }
  }
});
