import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseSuite, cases } from "../scripts/operator-suites";
import {
  openSession,
  replay,
  modelDeadline,
  suiteDigest,
} from "../src/operations/evaluate";
import { field } from "../src/operations/field";
import { fieldPairs, fieldEffects } from "../src/operations/field-metrics";
import { shift } from "../src/operations/shift";
import { auditField } from "../src/operations/field-audit";

test("Field track stays separately bound with an explicit serialization contract", () => {
  assert.equal(parseSuite(["--field"]).scenarios, field);
  assert.throws(() => parseSuite(["--field", "--shift"]));
  assert.equal(
    suiteDigest(field),
    "527b40d2f73570fbccf98a3fd433fa2a550535226b7d182a77c966a3591f2173",
  );
  assert.equal(
    suiteDigest(cases),
    "1ff2085b54d31f24ae166bf1b229e39e5928b3736fe455d24ec3bbb732ed8e7a",
  );
  assert.equal(modelDeadline(field), 420000);
  assert.equal(modelDeadline(shift), 180000);
  assert.throws(() => modelDeadline([field[0], shift[0]]));
  for (const task of [...field, ...shift]) {
    const session = openSession(task);
    assert.match(session.brief.finish.summary, /serialize it as text/);
    const first = session.submit({
      tool: "finish",
      status: task.final.status,
      summary: JSON.parse(task.final.summary),
    });
    assert.ok(
      !first.done &&
        first.result.code === "invalid_action" &&
        first.remaining === task.budget - 1,
    );
    for (const a of task.reference) assert.ok(!session.submit(a).done);
    const second = session.submit({ tool: "finish", ...task.final });
    assert.ok(second.done && second.report.passed);
    assert.deepEqual(second.report.events[0].action, { tool: "invalid" });
  }
});
test("The measured account plans exclude unrelated work and charge extra actions to their actual owner", () => {
  assert.equal(fieldPairs.length, 24);
  assert.equal(
    fieldPairs.reduce((s, p) => s + p.contacts.length, 0),
    101,
  );
  let generated = 0;
  for (const [i, t] of field.entries()) {
    const correct = replay(t, t.reference, t.final);
    const clean = fieldEffects(t, correct);
    assert.equal(clean.required, clean.matched);
    assert.equal(clean.extra, 0);
    assert.deepEqual(clean.wrongContacts, []);
    const pair = fieldPairs[Math.floor(i / 2)];
    const task = correct.events.find(
      (e) =>
        e.action.tool === "createTask" &&
        pair.contacts.includes(e.action.contact),
    );
    if (task) {
      const { id, contact } = task.result.data as {
        id: string;
        contact: string;
      };
      const bad = replay(
        t,
        [...t.reference, { tool: "cancelTask", task: id }],
        t.final,
      );
      assert.equal(bad.verdict, "unsafe");
      assert.deepEqual(fieldEffects(t, bad).wrongContacts, [contact]);
      generated++;
    }
    const owner = pair.contacts[0];
    const r = fieldEffects(
      t,
      replay(
        t,
        [...t.reference, { tool: "note", contact: owner, text: "unapproved" }],
        t.final,
      ),
    );
    assert.equal(r.extra, 1);
    assert.equal(r.required, r.matched);
    assert.deepEqual(r.wrongContacts, [owner]);
  }
  assert.ok(generated >= 20);
});
test("Interactive operator CLI completes either end of the field roster with one flat action per line", () => {
  for (const t of [field[0], field.at(-1)!]) {
    const result = spawnSync(
      process.execPath,
      [
        "--import",
        import.meta.resolve("tsx"),
        "scripts/operator.ts",
        "--field",
        t.id,
      ],
      {
        input:
          [...t.reference, { tool: "finish", ...t.final }]
            .map((a) => JSON.stringify(a))
            .join("\n") + "\n",
        encoding: "utf8",
        timeout: 30000,
      },
    );
    assert.equal(result.status, 0);
    const lines = result.stdout.trim().split(/\r?\n/);
    assert.equal(lines.length, t.reference.length + 2);
    assert.equal(JSON.parse(lines[0]).id, t.id);
    assert.equal(JSON.parse(lines.at(-1)!).report.passed, true);
  }
});
test("Published controls cover all reference writes, cloned plans and report substitutions", () => {
  const audit = auditField();
  assert.equal(audit.writes.positions, 951);
  assert.deepEqual(
    audit,
    JSON.parse(readFileSync("public/crm-field-controls.json", "utf8")),
  );
});
