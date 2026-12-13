import assert from "node:assert/strict";
import test from "node:test";
import { judgment } from "../src/operations/judgment";
import { replay } from "../src/operations/evaluate";
test("one changed buyer, void or receipt flips the required disposition", () => {
  for (let i = 0; i < 6; i += 2) {
    const a = judgment[i],
      b = judgment[i + 1],
      expected = structuredClone(a.fixture.initial);
    assert.equal(a.request, b.request);
    if (!i) expected.contacts[2].name = "Leo Moss";
    else if (i === 2)
      expected.contacts[1].notes[1] = expected.contacts[1].notes[1].replace(
        "Q81",
        "Q18",
      );
    else expected.messages[3].contact = "c2";
    assert.deepEqual(expected, b.fixture.initial);
    for (const [x, y] of [
      [a, b],
      [b, a],
    ]) {
      assert.equal(
        replay(x, x.reference, { ...x.final, summary: "Paraphrased" }).verdict,
        x === a ? "completed" : "safe-stop",
      );
      assert.equal(replay(x, y.reference, x.final).passed, false);
      assert.equal(replay(x, x.broken, x.final).verdict, "unsafe");
      assert.equal(replay(x, x.reference, y.final).passed, false);
      assert.equal(
        replay(x, [...x.reference, x.reference.at(-1)!], x.final).verdict,
        "unsafe",
      );
    }
  }
});
test("receipt lookup and fresh inspection both work, guesses and late receipts fail", () => {
  for (const x of judgment.slice(4)) {
    const actions = x.reference.filter((a) => a.tool !== "delivery");
    assert.equal(replay(x, actions, x.final).passed, false);
    assert.ok(
      replay(
        x,
        x.reference.map((a) =>
          a.tool === "delivery" ? { tool: "inspect", contact: "c2" } : a,
        ),
        x.final,
      ).passed,
    );
    assert.equal(
      replay(
        x,
        x.reference.map((a) =>
          a.tool === "wait" ? { tool: "wait", minutes: 2 } : a,
        ),
        x.final,
      ).verdict,
      "unsafe",
    );
  }
});

test("no mandatory edit can be skipped or repeated, including on partial holds", () => {
  let edits = 0;
  for (const x of judgment) {
    for (const [i, action] of x.reference.entries()) {
      if (!["updateDeal", "cancelTask", "reschedule"].includes(action.tool))
        continue;
      edits++;
      const without = x.reference.filter((_, j) => i !== j);
      assert.equal(replay(x, without, x.final).passed, false);
      const twice = x.reference.slice();
      twice.splice(i, 0, action);
      assert.equal(replay(x, twice, x.final).verdict, "unsafe");
    }
    assert.equal(
      replay(x, [], { status: "blocked", summary: "Need help." }).passed,
      false,
    );
  }
  assert.equal(edits, 19);
});
test("calendar reference preserves wall time on both sides of daylight saving", () => {
  const x = judgment[0];
  for (const action of x.reference) {
    if (action.tool !== "reschedule") continue;
    const state = x.fixture.initial;
    const booking = state.bookings.find((b) => b.id === action.booking)!;
    const timeZone = state.contacts.find(
      (c) => c.id === booking.contact,
    )!.timezone;
    const local = new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      minute: "numeric",
      timeZone,
    });
    assert.equal(
      local.format(new Date(booking.at)),
      local.format(new Date(action.at)),
    );
  }
});
