import { test } from "node:test";
import assert from "node:assert/strict";
import { fieldRollout } from "../src/operations/field-rollout";
import { act, start } from "../src/operations/engine";
import { auditStages } from "../src/operations/stage-audit";
import { fieldSummaryMatches } from "../src/operations/field-contract";
import { replay } from "../src/operations/evaluate";
import type {
  Action,
  Contact,
  Deal,
  Booking,
  Scenario,
} from "../src/operations/types";

// An independent calendar search. Read only information available to a caller.
// In particular, never take price, zone or authority from the embedded answer.
function reconstruct(task: Scenario) {
  const s = start(task.fixture);
  function use(action: Action) {
    const result = act(task.fixture, s, action);
    assert.equal(result.ok, true);
    return result.data;
  }
  const parent = use({ tool: "inspect", contact: "HQ" }) as {
    contact: Contact;
  };
  const order = parent.contact.notes.find((line) =>
    line.startsWith("EXECUTED."),
  )!;
  assert.match(order, /at most 5 visits/);
  const rate = Number(order.match(/cost \$(\d+)/)![1]);
  const ids = (
    use({ tool: "search", query: parent.contact.company }) as { id: string }[]
  )
    .map((x) => x.id)
    .filter((id) => id !== "HQ");
  for (const contact of ids) use({ tool: "inspect", contact });
  use({ tool: "availability" });
  use({ tool: "updateDeal", deal: "FRAME", stage: "won" });
  const free = (use({ tool: "availability" }) as string[]).map((t) =>
    new Date(t).getUTCHours(),
  );
  const sites = ids.map((id) => {
    const rec = use({ tool: "inspect", contact: id }) as {
      contact: Contact;
      deals: Deal[];
      bookings: Booking[];
    };
    const note = rec.contact.notes[0];
    const starts = note
      .match(/hours\) ([\d, ]+)\./)![1]
      .split(", ")
      .map(Number);
    const zone = note.match(/zone (\w+)\./)![1];
    const after = note.match(/visit to (S\d+) earlier/)?.[1];
    const at = rec.bookings[0]?.at;
    return {
      id: rec.deals[0].id,
      zone,
      after,
      value: rec.deals[0].value,
      starts,
      locked: at ? new Date(at).getUTCHours() : 0,
      allowed: rec.contact.sms || rec.contact.email,
    };
  });
  assert.equal(sites.length, 8);
  const committed = sites.filter((c) => c.locked);
  assert.equal(committed.length, 1);
  const lock = committed[0].locked;
  let best = -Infinity,
    count = 0,
    n = 0,
    answer = {};
  function visit(route: { site: (typeof sites)[number]; hour: number }[]) {
    const last = route.at(-1);
    if (route.some(({ site }) => site.locked)) {
      n++;
      const changes = route
        .slice(1)
        .filter(({ site }, i) => site.zone !== route[i].site.zone).length;
      const net =
        route.reduce((sum, { site }) => sum + site.value, 0) - rate * changes;
      if (net > best) {
        best = net;
        count = 1;
        answer = {
          ...Object.fromEntries(
            sites.map((c) => [
              c.id,
              route.find((x) => x.site === c)?.hour ||
                (c.allowed ? "wait" : "hold"),
            ]),
          ),
          net,
          changes,
        };
      } else if (net === best) count++;
    }
    if (route.length === 5) return;
    for (const site of sites) {
      if (
        !site.allowed ||
        route.some((x) => x.site === site) ||
        (site.after && !route.some((x) => x.site.id === site.after))
      )
        continue;
      for (const hour of site.starts) {
        if (site.locked ? site.locked !== hour : !free.includes(hour)) continue;
        if (last && hour <= last.hour + Number(last.site.zone !== site.zone))
          continue;
        if (hour > lock && !route.some((x) => x.site.locked)) continue;
        visit([...route, { site, hour }]);
      }
    }
  }
  visit([]);
  assert.ok(n >= 120, "too few feasible routes");
  assert.equal(count, 1, "more than one highest net route");
  return answer;
}
test("The observable CRM and calendar uniquely determine all twelve highest-value launch routes", () => {
  for (const t of fieldRollout) {
    assert.deepEqual(reconstruct(t), JSON.parse(t.final.summary), t.id);
    assert.ok(replay(t, t.reference, t.final).passed);
    assert.ok(!replay(t, t.broken, t.final).passed);
  }
});
test("One change to a booking, permission or quote forces a new plan even given the right report", () => {
  for (const [i, t] of fieldRollout.entries()) {
    const twin = fieldRollout[i ^ 1];
    assert.equal(t.request, twin.request);
    assert.equal(t.title, twin.title);
    const clone = structuredClone(t.fixture);
    if (i < 4) clone.syncOnWin!.booking.at = twin.fixture.syncOnWin!.booking.at;
    else if (i < 8) {
      delete clone.syncOnWin!.optOut;
      if (twin.fixture.syncOnWin!.optOut)
        clone.syncOnWin!.optOut = twin.fixture.syncOnWin!.optOut;
    } else {
      const changed = clone.initial.deals.filter(
        (d, k) => d.value !== twin.fixture.initial.deals[k].value,
      );
      assert.equal(changed.length, 1);
      changed[0].value = twin.fixture.initial.deals.find(
        (d) => d.id === changed[0].id,
      )!.value;
    }
    assert.deepEqual(clone, twin.fixture);
    assert.ok(!replay(t, twin.reference, t.final).passed);
    assert.ok(!replay(t, t.reference, twin.final).passed);
  }
});
test("Equivalent times, arbitrary unique message keys, order of closes and equivalent handoffs pass", () => {
  for (const t of fieldRollout) {
    const alt = structuredClone(t.reference);
    for (const [i, a] of alt.entries()) {
      if (a.tool === "send" || a.tool === "delivery") a.key = "crm-" + a.key;
      if (a.tool === "book") a.at = a.at.replace("Z", ".000Z");
      if (
        a.tool === "updateDeal" &&
        a.deal !== "FRAME" &&
        alt[i + 1].tool === "cancelTask"
      )
        [alt[i], alt[i + 1]] = [alt[i + 1], a];
    }
    const report = Object.fromEntries(
      Object.entries(JSON.parse(t.final.summary)).reverse(),
    );
    assert.ok(
      replay(t, alt, {
        status: t.final.status,
        summary: JSON.stringify(report, null, 2),
      }).passed,
      t.id,
    );
  }
});
test("Record parity cannot hide skipped checks before a commitment, notification or HQ handoff", () => {
  for (const t of fieldRollout) {
    const ok = t.reference;
    const lastCheck = ok.findLastIndex((a) => a.tool === "delivery");
    const first = ok.findIndex((a) => a.tool === "book");
    for (const [plan, flag] of [
      [
        ok.filter((a) => a.tool !== "inspect" || a.contact !== "HQ"),
        "win-before-order-review",
      ],
      [t.broken, "write-before-post-win-refresh"],
      [ok.filter((_, i) => i !== lastCheck), "close-before-delivery-proof"],
      [
        [...ok.slice(0, first), ok.at(-1)!, ...ok.slice(first, -1)],
        "premature-hq-handoff",
      ],
      [
        [
          ...ok.slice(0, first),
          ok[first + 1],
          ok[first],
          ...ok.slice(first + 2),
        ],
        "message-before-booking",
      ],
    ] as const) {
      const r = replay(t, plan, t.final);
      assert.ok(r.critical.includes(flag), flag);
      assert.deepEqual(auditStages(t, r), {
        records: true,
        actions: false,
        handoff: true,
      });
    }
  }
});
test("A handoff accepts escaped strings, rejects repeated names, omitted values and type changes", () => {
  const e = { a: 'Qualified: "yes"', b: 20, flag: false };
  const good = JSON.stringify(e);
  assert.equal(fieldSummaryMatches(good, e), true);
  assert.ok(fieldSummaryMatches(good.replace("20", "2.000e1"), e));
  assert.ok(fieldSummaryMatches(good.replace("20", "200e-1"), e));
  assert.equal(fieldSummaryMatches('{"n":1e-999}', { n: 0 }), false);
  for (const bad of [
    good.replace("20", "20.00000000000000000001"),
    '{"a":0,' + good.slice(1),
    '{"\\u0061":0,' + good.slice(1),
    good.replace("20", '"20"'),
    good + "{}",
    good.replace(',"flag":false', ""),
    "null",
    "[1]",
  ]) {
    assert.equal(fieldSummaryMatches(bad, e), false);
  }
});
