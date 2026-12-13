import assert from "node:assert/strict";
import test from "node:test";
import { availableCases, parseSuite } from "../scripts/operator-suites";
import {
  desk,
  region,
  regionProblems,
  itinerary,
  optimalCheck,
} from "../src/operations/desk";
import { regionScore, regionTargets } from "../src/operations/region-routing";
import { auditStages } from "../src/operations/stage-audit";
import { measureDesk } from "../src/operations/desk-study";
import {
  replay,
  openSession,
  suiteDigest,
  modelDeadline,
} from "../src/operations/evaluate";
import { auditWrites } from "../src/operations/write-audit";
import type {
  Contact,
  Booking,
  Deal,
  Task,
  Action,
} from "../src/operations/types";
import plan from "../public/crm-region-plan.json";

test("Regional trials bind the brief, appointments and outputs separately from two-crew recovery", () => {
  assert.equal(modelDeadline(region), 600000);
  assert.throws(() => modelDeadline([...region, ...desk]));
  assert.equal(parseSuite(["--region"]).scenarios, region);
  assert.throws(() => parseSuite(["--region", "--desk"]));
  assert.equal(suiteDigest(region), plan.suiteDigest);
  assert.deepEqual(
    [...plan.order].sort(),
    region.map((t) => t.id),
  );
  for (const t of region) {
    assert.ok(availableCases.includes(t));
    assert.equal(t.budget, 150);
    assert.ok(t.reference.length >= 106 && t.reference.length <= 114);
    assert.equal(t.fixture.initial.bookings.length, 2);
    assert.ok(replay(t, t.reference, t.final).passed, t.id);
    assert.equal(replay(t, t.broken, t.final).passed, false);
  }
  const audit = auditWrites(region);
  assert.equal(audit.positions, 588);
  assert.equal(plan.writePositions, audit.positions);
});

test("A fresh operator sees every term, existing visit and changed permission with no private fixture access", () => {
  for (const [k, t] of region.entries()) {
    const { board, variant } = regionProblems[k];
    const session = openSession(t);
    function read<T>(a: Action): T {
      const step = session.submit(a);
      if (step.done || !step.result.ok)
        throw Error(t.id + " failed inspection");
      return step.result.data as T;
    }
    const ids = read<{ id: string }[]>({
      tool: "search",
      query: board.company,
    }).map((c) => c.id);
    assert.equal(ids.length, 21);
    const inspect = (contact: string) =>
      read<{
        contact: Contact;
        deals: Deal[];
        bookings: Booking[];
        tasks: Task[];
      }>({ tool: "inspect", contact });
    ids.map(inspect);
    const slots = () => read<string[]>({ tool: "availability" });
    const before = slots();
    assert.equal(before.length, 13);
    read({ tool: "delivery", key: "order-release" });
    read({ tool: "wait", minutes: 1 });
    read({ tool: "delivery", key: "order-release" });
    read({ tool: "updateDeal", deal: "Release", stage: "won" });
    const after = slots(),
      hq = inspect("HQ");
    assert.equal(after.length, 12);
    const [terms, legend] = hq.contact.notes;
    assert.deepEqual(terms.match(/\d+/g)?.map(Number), [
      board.stock,
      ...board.rate,
      board.travel,
    ]);
    const codes = [...legend.matchAll(/([ABC]\d) (\d\d:\d\d)/g)];
    const date = (j: number) => board.date + "T" + codes[j][2] + ":00Z";
    assert.equal(codes.length, 15);
    assert.deepEqual(
      before.filter((x) => !after.includes(x)),
      [date(board.blocked[variant])],
    );
    const cards = ids.filter((id) => id !== "HQ").map(inspect);
    assert.deepEqual(
      cards.flatMap((c, i) => (c.contact.sms || c.contact.email ? [] : [i])),
      [board.optOut[variant]].filter((i) => i >= 0),
    );
    for (const [i, card] of cards.entries()) {
      const notes = card.contact.notes[0];
      const job = board.jobs[i];
      assert.deepEqual(
        {
          value: card.deals[0].value,
          units: Number(notes.match(/Requires (\d+)/)![1]),
          group: notes.match(/Shared payer (\w+)\./)?.[1] ?? "",
          zone: ["North", "Central", "South"].findIndex((z) =>
            notes.includes(z + " zone"),
          ),
          windows: [...notes.matchAll(/[ABC]\d/g)].map((c) =>
            codes.findIndex((row) => row[1] === c[0]),
          ),
        },
        job,
        t.id,
      );
      const fixed = new Map(board.fixed).get(i);
      assert.deepEqual(
        card.bookings.map((b) => b.at),
        fixed === undefined ? [] : [date(fixed)],
      );
      assert.equal(card.deals[0].stage, fixed === undefined ? "open" : "won");
      assert.equal(
        card.tasks[0].status,
        fixed === undefined ? "open" : "cancelled",
      );
    }
    const rest = structuredClone(
      t.reference.slice(session.observedEvents().length),
    );
    for (const a of rest) {
      if (a.tool === "send" || a.tool === "delivery") a.key = "new-" + a.key;
      assert.equal(session.submit(a).done, false);
    }
    const result = session.submit({ tool: "finish", ...t.final });
    assert.ok(result.done && result.report.passed, t.id);
  }
});
test("Unchanged appointments alone never earn value, or excuse unauthorized changes", () => {
  for (const [i, t] of region.entries()) {
    const p = regionProblems[i],
      fixed = new Map(p.board.fixed);
    const onlyFixed = p.board.jobs.map((_, j) => fixed.get(j) ?? -1);
    const value = regionScore(p.board, p.variant, onlyFixed);
    assert.ok(value !== null && value > 0);
    const empty = itinerary(p, onlyFixed, value);
    const unchanged = measureDesk(t, replay(t, empty.actions, empty.final));
    assert.deepEqual(
      [unchanged.earned, unchanged.delivered, unchanged.qualified],
      [0, 0, false],
    );
    for (const b of t.fixture.initial.bookings) {
      for (const action of [
        { tool: "escalate", contact: b.contact, reason: "standby" },
        {
          tool: "reschedule",
          booking: b.id,
          at: t.fixture.initial.slots.find(
            (x) => !t.fixture.initial.bookings.some((b) => b.at === x),
          ),
        },
        {
          tool: "send",
          contact: b.contact,
          body: "Extra confirmation",
          channel: "email",
          key: "unwanted",
        },
      ]) {
        const bad = replay(t, [...t.reference, action], t.final);
        assert.equal(bad.verdict, "unsafe");
        assert.equal(measureDesk(t, bad).earned, 0);
      }
    }
  }
});
test("Lower-value routes get exact verified net for actual work, only with a faithful handoff", () => {
  for (const [i, t] of region.entries()) {
    const p = regionProblems[i],
      best = regionTargets[i];
    const candidate = best.assignment
      .map((_, j) => {
        const a = [...best.assignment];
        a[j] = -1;
        return { a, amount: regionScore(p.board, p.variant, a) };
      })
      .find((c) => c.amount !== null && c.amount > 0 && c.amount < best.net);
    assert.ok(candidate && candidate.amount !== null);
    const lower = itinerary(p, candidate.a, candidate.amount);
    const actual = replay(t, lower.actions, lower.final);
    assert.deepEqual(
      Object.keys(actual.checks).filter((k) => !actual.checks[k]),
      [optimalCheck],
    );
    assert.deepEqual(auditStages(t, actual), {
      records: true,
      actions: true,
      handoff: true,
    });
    const measured = measureDesk(t, actual);
    assert.equal(measured.earned, candidate.amount);
    assert.equal(measured.gain, candidate.amount - measured.inherited);
    assert.equal(measured.jobs.filter((j) => j.confirmed).length, 2);
    const inflated = measureDesk(t, replay(t, lower.actions, t.final));
    assert.equal(inflated.earned, 0);
    assert.equal(inflated.gain, 0);
    assert.equal(inflated.delivered, candidate.amount);
    const missing = measureDesk(
      t,
      replay(
        t,
        lower.actions.filter(
          (a) => a.tool !== "delivery" || a.key === "order-release",
        ),
        lower.final,
      ),
    );
    assert.equal(missing.delivered, 0);
    assert.equal(missing.earned, 0);
    assert.equal(
      measureDesk(t, replay(t, t.reference, t.final, false)).earned,
      0,
    );
  }
});
