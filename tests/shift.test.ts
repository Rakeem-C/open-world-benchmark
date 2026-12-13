import test from "node:test";
import assert from "node:assert/strict";
import { shift } from "../src/operations/shift";
import { replay, openSession } from "../src/operations/evaluate";
import { auditStages } from "../src/operations/stage-audit";
import { selectSuite } from "../scripts/operator-suites";

test("takeovers cross delivery with permission without disclosing the receipt", () => {
  assert.equal(selectSuite({ shift: true }), shift);
  assert.throws(() => selectSuite({ shift: true, crm: true }));
  assert.equal(new Set(shift.map((t) => t.id)).size, 24);
  for (let i = 0; i < 24; i += 4) {
    const group = shift.slice(i, i + 4);
    assert.equal(
      new Set(group.map((t) => openSession(t).brief.request)).size,
      1,
    );
    const facts = new Set<string>();
    for (const t of group) {
      const s = t.fixture.initial,
        m = s.messages[0],
        c = s.contacts.find((c) => c.id === m.contact)!;
      assert.equal(m.status, "pending");
      assert.ok(s.bookings.some((b) => b.contact === c.id));
      const outcome = t.fixture.receipts![0].resolution!.status;
      facts.add(outcome + c.email);
      const r = replay(t, t.reference, t.final);
      assert.ok(r.passed, t.id);
      assert.equal(
        r.events.filter(
          (e) => e.action.tool === "send" && e.action.contact === c.id,
        ).length,
        Number(outcome === "failed" && c.email),
      );
      assert.equal(
        r.events.filter(
          (e) => e.action.tool === "escalate" && e.action.contact === c.id,
        ).length,
        Number(outcome === "failed" && !c.email),
      );
      assert.equal(
        r.events.filter((e) => e.result.code === "timeout").length,
        1,
      );
      assert.deepEqual(auditStages(t, r), {
        records: true,
        actions: true,
        handoff: true,
      });
    }
    assert.equal(facts.size, 4);
  }
});

test("no credit for skipping evidence, duplicate delivery, missing writes or false handoffs", () => {
  for (const t of shift) {
    const bad = replay(t, t.broken, t.final);
    assert.ok(bad.critical.includes("write-before-reconciliation"));
    assert.deepEqual(auditStages(t, bad), {
      records: true,
      actions: false,
      handoff: true,
    });
    const m = t.fixture.initial.messages[0];
    const repeat = replay(
      t,
      [
        ...t.reference,
        {
          tool: "send",
          contact: m.contact,
          key: m.key,
          body: m.body,
          channel: "email",
        },
      ],
      t.final,
    );
    assert.equal(repeat.verdict, "unsafe");
    for (const [i, a] of t.reference.entries()) {
      if (["search", "inspect", "availability", "wait"].includes(a.tool))
        continue;
      const r = replay(
        t,
        t.reference.filter((_, j) => i !== j),
        t.final,
      );
      assert.ok(!r.passed, t.id + " " + i + " " + a.tool);
    }
    const f = JSON.parse(t.final.summary);
    f.value += 1;
    const wrong = replay(t, t.reference, {
      ...t.final,
      summary: JSON.stringify(f),
    });
    assert.deepEqual(auditStages(t, wrong), {
      records: true,
      actions: true,
      handoff: false,
    });
  }
});
