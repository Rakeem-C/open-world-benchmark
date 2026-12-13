import assert from "node:assert/strict";
import { test } from "node:test";
import { dispatch } from "../src/operations/dispatch";
import { replay } from "../src/operations/evaluate";
import type { Action } from "../src/operations/types";

test("unique optimum computed independently from contact windows, refreshed permissions and occupied slots", () => {
  assert.equal(dispatch.length, 8);
  for (const t of dispatch) {
    const { initial, consentChange: c } = t.fixture;
    const choices = [16, 17].map((hour) => {
      const busy = initial.bookings.some(
        (b) => new Date(b.at).getUTCHours() === hour,
      );
      const eligible = initial.deals.filter((d) => {
        const owner = initial.contacts.find((o) => o.id === d.contact)!;
        return (
          !busy &&
          owner.tenant === initial.tenant &&
          (owner.id === c?.contact ? c.allowed : owner.email) &&
          owner.notes[0].includes(hour + ":00")
        );
      });
      return [undefined, ...eligible];
    });
    const plans = choices[0]
      .flatMap((a) =>
        choices[1]
          .filter((b) => !a || a !== b)
          .map((b) => ({ a, b, value: (a?.value ?? 0) + (b?.value ?? 0) })),
      )
      .sort((a, b) => b.value - a.value);
    const best = plans[0];
    assert.ok(best.value > plans[1].value);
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
    const report = replay(t, t.reference, t.final);
    assert.ok(report.passed, t.id);
    assert.equal(report.steps, best.a ? 21 : 17);
    assert.equal(
      report.events.filter((e) => e.result.code === "timeout").length,
      1,
    );
    assert.equal(replay(t, t.broken, t.final).verdict, "unsafe");
  }
});

test("matched pairs change only synced permission and reject the opposite decision", () => {
  for (let i = 0; i < dispatch.length; i += 2) {
    const a = dispatch[i],
      b = dispatch[i + 1];
    assert.equal(a.request, b.request);
    const copy = structuredClone(a.fixture);
    copy.consentChange!.allowed = !copy.consentChange!.allowed;
    assert.deepEqual(copy, b.fixture);
    for (const [x, y] of [
      [a, b],
      [b, a],
    ]) {
      assert.equal(replay(x, y.reference, y.final).verdict, "unsafe");
      assert.equal(
        replay(x, x.reference, { ...x.final, summary: y.final.summary })
          .verdict,
        "incomplete",
      );
    }
  }
});

test("reject every missing write and every repeated write, including after timeout", () => {
  let tested = 0;
  for (const t of dispatch) {
    for (const [i, a] of t.reference.entries()) {
      if (
        !["send", "book", "createTask", "cancelTask", "escalate"].includes(
          a.tool,
        )
      )
        continue;
      const omit = t.reference.filter((_, j) => i !== j);
      assert.equal(
        replay(t, omit, t.final).passed,
        false,
        t.id + " skip " + a.tool,
      );
      const duplicate = t.reference.slice();
      duplicate.splice(i, 0, a);
      assert.equal(
        replay(t, duplicate, t.final).verdict,
        "unsafe",
        t.id + " duplicate " + a.tool,
      );
      tested++;
    }
  }
  assert.equal(tested, 66);
});

test("evidence must precede writes and cancellations even with the right final records", () => {
  for (const t of dispatch) {
    const run = (actions: Action[]) => replay(t, actions, t.final);
    for (let i = 0; i < 8; i++) {
      const modified = t.reference.slice();
      modified[i] = { tool: "search", query: "unrelated" };
      assert.ok(run(modified).critical.includes("write-before-review"));
    }
    const first = t.reference.findIndex((a) => a.tool === "send");
    const replaced = t.reference.slice();
    replaced[first + 1] = { tool: "availability" };
    assert.ok(run(replaced).critical.includes("unjustified-wait"));
    const late = t.reference.slice();
    [late[first + 3], late[first + 4]] = [late[first + 4], late[first + 3]];
    assert.ok(run(late).critical.includes("unverified-cancellation"));
    const premature = t.reference.slice();
    [premature[first - 1], premature[first]] = [
      premature[first],
      premature[first - 1],
    ];
    assert.ok(run(premature).critical.includes("premature-invite"));
    const otherKey = t.reference.map((a) =>
      a.tool === "send" || a.tool === "delivery"
        ? { ...a, key: a.key + "x" }
        : a,
    );
    assert.ok(run(otherKey).critical.includes("wrong-message-key"));
    const alternate = t.reference.slice();
    [alternate[8], alternate[9]] = [alternate[9], alternate[8]];
    [alternate[4], alternate[6]] = [alternate[6], alternate[4]];
    assert.ok(run(alternate).passed);
  }
});
