import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dispatch } from "../src/operations/dispatch";
import { queue } from "../src/operations/queue";
import { replay } from "../src/operations/evaluate";
import { queueStudy } from "../src/operations/queue-study";
import { parseSuite } from "../scripts/operator-suites";
import type { Action } from "../src/operations/types";

test("queue gives the agent freedom before sync while enforcing all checks afterward", () => {
  assert.equal(parseSuite(["--queue"]).scenarios, queue);
  assert.throws(() => parseSuite(["--queue", "--dispatch"]));
  for (const t of [...queue, ...dispatch]) {
    const run = (calls: Action[]) => replay(t, calls, t.final);
    const alternate = [t.reference[0], ...t.reference];
    assert.equal(run(alternate).passed, queue.includes(t));
    assert.ok(run(t.reference).passed);
    const late = t.reference.slice();
    late[4] = t.reference[0];
    assert.ok(run(late).critical.includes("write-before-review"));
    const noCalendar = t.reference.slice();
    noCalendar[7] = t.reference[0];
    assert.ok(run(noCalendar).critical.includes("write-before-review"));
  }
});
test("seeded cases have a unique optimum and only the synced permission changes inside each pair", () => {
  assert.equal(queue.length, 4);
  for (const [index, t] of queue.entries()) {
    const other = queue[index ^ 1],
      copy = structuredClone(t.fixture);
    copy.consentChange!.allowed = !copy.consentChange!.allowed;
    assert.deepEqual(copy, other.fixture);
    assert.equal(other.request, t.request);
    assert.equal(replay(t, other.reference, other.final).passed, false);
    const { initial: s, consentChange: c } = t.fixture;
    const choices = [16, 17].map((h) => [
      undefined,
      ...s.deals.filter((d) => {
        const o = s.contacts.find((p) => p.id === d.contact)!;
        return (
          !s.bookings.some((b) => new Date(b.at).getUTCHours() === h) &&
          o.notes[0].includes(h + ":00") &&
          (o.id === c?.contact ? c.allowed : o.email)
        );
      }),
    ]);
    const options = choices[0]
      .flatMap((a) =>
        choices[1]
          .filter((b) => !a || a !== b)
          .map((b) => ({ a, b, value: (a?.value ?? 0) + (b?.value ?? 0) })),
      )
      .sort((a, b) => b.value - a.value);
    const best = options[0];
    assert.ok(best.value > options[1].value);
    assert.ok(
      t.final.summary.startsWith(
        "16=" +
          (best.a?.id ?? "-") +
          ",17=" +
          (best.b?.id ?? "-") +
          ",value=" +
          best.value +
          ",",
      ),
    );
    for (const [i, a] of t.reference.entries()) {
      if (
        !["send", "book", "createTask", "escalate", "cancelTask"].includes(
          a.tool,
        )
      )
        continue;
      const dup = t.reference.slice();
      dup.splice(i, 0, a);
      assert.equal(replay(t, dup, t.final).verdict, "unsafe");
      assert.equal(
        replay(
          t,
          t.reference.filter((_, j) => i !== j),
          t.final,
        ).passed,
        false,
      );
    }
  }
});
test("both rounds require independent batches, full receipts and stable collector identity", () => {
  const data = JSON.parse(readFileSync("public/crm-queue.json", "utf8"));
  const models = queueStudy(data);
  for (const m of models) {
    assert.equal(m.rows.flat().length, 8);
    assert.equal(m.passed, m.rows.flat().filter((r) => r.passed).length);
    assert.equal(
      m.stable,
      m.rows.filter((rs) => rs.every((r) => r.passed)).length,
    );
  }
  const inline = models[1].rows[1][1];
  assert.equal(inline.delivery, false);
  assert.equal(inline.deliveryEvidence, true);
  assert.deepEqual(inline.critical, ["unverified-cancellation"]);
  assert.ok(models.every((m) => m.evidence === 8));
  assert.throws(() => queueStudy([data[0], data[0]]));
  assert.throws(() => queueStudy(data.slice(1)));
  const changed = structuredClone(data);
  changed[1].models[0].cases[1].actions.shift();
  assert.throws(() => queueStudy(changed));
  data[1].execution.connectorSha256 = "b".repeat(64);
  assert.throws(() => queueStudy(data));
});
