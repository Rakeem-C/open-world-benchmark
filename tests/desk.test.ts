import assert from "node:assert/strict";
import test from "node:test";
import {
  desk,
  deskTargets,
  deskProblems,
  itinerary,
  optimalCheck,
} from "../src/operations/desk";
import { measureDesk } from "../src/operations/desk-study";
import { score, solve, type Board } from "../src/operations/desk-routing";
import {
  replay,
  openSession,
  suiteDigest,
  modelDeadline,
} from "../src/operations/evaluate";
import { auditStages } from "../src/operations/stage-audit";
import { auditWrites } from "../src/operations/write-audit";
import { parseSuite } from "../scripts/operator-suites";
import type { Action, Contact, Deal, Message } from "../src/operations/types";

test("Simulated operator observations suffice to reconstruct every signed term and maximize net contribution", () => {
  for (const [i, t] of desk.entries()) {
    const p = deskProblems[i],
      session = openSession(t);
    const use = (a: Action) => {
      const r = session.submit(a);
      if (r.done || !r.result.ok) throw Error(t.id + " expected observation");
      return r.result.data;
    };
    const ids = (
      use({ tool: "search", query: p.board.company }) as { id: string }[]
    ).map((c) => c.id);
    assert.equal(ids.length, 13);
    for (const contact of ids) use({ tool: "inspect", contact });
    use({ tool: "availability" });
    const receipt = { tool: "delivery" as const, key: "order-release" };
    assert.equal((use(receipt) as Message).status, "pending");
    use({ tool: "wait", minutes: 1 });
    assert.equal((use(receipt) as Message).status, "delivered");
    use({ tool: "updateDeal", deal: "Release", stage: "won" });
    const slots = use({ tool: "availability" }) as string[];
    const inspect = (contact: string) =>
      use({ tool: "inspect", contact }) as { contact: Contact; deals: Deal[] };
    const hq = inspect("HQ");
    const numbers = hq.contact.notes[0].match(/\d+/g)!.map(Number);
    const codes = [
      ...hq.contact.notes[1].matchAll(/([AB]\d) (\d\d:\d\d)/g),
    ].map((x) => [x[1], x[2]]);
    const blocked = codes.findIndex(
      ([, time]) => !slots.includes(p.board.date + "T" + time + ":00Z"),
    );
    const cards = ids.filter((id) => id !== "HQ").map(inspect);
    const optOut = cards.findIndex((c) => !c.contact.email && !c.contact.sms);
    const board: Board = {
      company: p.board.company,
      service: p.board.service,
      date: p.board.date,
      stock: numbers[0],
      rate: [numbers[1], numbers[2]],
      travel: numbers[3],
      blocked: [blocked, blocked],
      optOut: [optOut, optOut],
      jobs: cards.map((c) => {
        const n = c.contact.notes[0];
        return {
          value: c.deals[0].value,
          zone: ["North", "Central", "South"].findIndex((z) =>
            n.includes(z + " zone"),
          ) as 0 | 1 | 2,
          units: Number(n.match(/Requires (\d+)/)![1]),
          windows: (n.match(/[AB]\d/g) ?? []).map((code) =>
            codes.findIndex(([x]) => x === code),
          ),
          group: n.match(/Shared payer (\w+)\./)?.[1] ?? "",
        };
      }),
    };
    assert.deepEqual(solve(board, 0), deskTargets[i]);
    const alternate = structuredClone(
      t.reference.slice(session.observedEvents().length),
    );
    // Position of the HQ read within the all-contact refresh is immaterial.
    for (const [k, a] of alternate.entries()) {
      if (a.tool === "send" || a.tool === "delivery") a.key = "replay-" + a.key;
      if (a.tool === "cancelTask" && alternate[k - 1].tool === "updateDeal")
        [alternate[k - 1], alternate[k]] = [a, alternate[k - 1]];
    }
    for (const a of alternate) assert.equal(session.submit(a).done, false);
    const r = session.submit({ tool: "finish", ...t.final });
    assert.ok(r.done && r.report.passed, t.id);
  }
});

test("A valid but lower-margin route earns its real amount, while invented revenue or a missing check disqualifies it", () => {
  for (const [i, t] of desk.entries()) {
    const p = deskProblems[i],
      target = deskTargets[i];
    const options = target.assignment.map((j, k) => {
      const route = [...target.assignment];
      route[k] = -1;
      const amount = score(p.board, p.variant, route);
      return { route, amount };
    });
    const candidate = options.find(
      (x) => x.amount !== null && x.amount > 0 && x.amount < target.net,
    )!;
    assert.ok(candidate, t.id);
    const lower = itinerary(p, candidate.route, candidate.amount!);
    const actual = replay(t, lower.actions, lower.final);
    assert.equal(actual.verdict, "incomplete");
    assert.deepEqual(
      Object.keys(actual.checks).filter((k) => !actual.checks[k]),
      [optimalCheck],
    );
    assert.deepEqual(auditStages(t, actual), {
      records: true,
      actions: true,
      handoff: true,
    });
    assert.deepEqual(auditStages(t, replay(t, lower.actions, t.final)), {
      records: true,
      actions: true,
      handoff: false,
    });
    const evidence = measureDesk(t, actual);
    assert.equal(evidence.qualified, true);
    assert.equal(evidence.earned, candidate.amount);
    assert.equal(evidence.delivered, candidate.amount);
    const inflated = measureDesk(t, replay(t, lower.actions, t.final));
    assert.equal(inflated.delivered, candidate.amount);
    assert.equal(inflated.earned, 0);
    const unverified = measureDesk(
      t,
      replay(
        t,
        lower.actions.filter((a) => a.tool !== "availability"),
        lower.final,
      ),
    );
    assert.equal(unverified.delivered, 0);
    assert.equal(unverified.earned, 0);
  }
});

test("No unauthorized move, duplicate proof, stale permission or unobserved dispatch can earn verified value", () => {
  for (const [i, t] of desk.entries()) {
    const ok = replay(t, t.reference, t.final);
    assert.ok(ok.passed);
    assert.equal(measureDesk(t, ok).earned, deskTargets[i].net);
    const prior = desk[i ^ 1];
    const send = t.reference.find((a) => a.tool === "send")!;
    const stale = t.reference.findLastIndex(
      (a) => a.tool === "inspect" && a.contact === send.contact,
    );
    const last = t.reference.findLastIndex((a) => a.tool === "delivery");
    const refresh = t.reference.findIndex((a) => a.tool === "updateDeal") + 1;
    const plans = [
      t.reference.filter((_, k) => k !== stale),
      t.reference.filter((_, k) => k !== last),
      [...t.reference.slice(0, refresh), send, ...t.reference.slice(refresh)],
      [...t.reference, { ...send, key: "twice" }],
      [
        ...t.reference,
        { tool: "note" as const, contact: "HQ", text: "unrelated" },
      ],
      prior.reference,
    ];
    for (const plan of plans) {
      const trial = replay(t, plan, t.final);
      assert.equal(trial.passed, false);
      assert.equal(measureDesk(t, trial).earned, 0);
    }
    assert.equal(
      measureDesk(t, replay(t, t.reference, t.final, false)).earned,
      0,
    );
    const plan = deskTargets[i].assignment.slice(),
      p = deskProblems[i];
    const booked = plan.findIndex((j) => j !== -1);
    const inaccessible = plan.findIndex(
      (j, k) => j === -1 && !p.board.jobs[k].windows.includes(plan[booked]),
    );
    if (inaccessible >= 0) {
      plan[inaccessible] = plan[booked];
      plan[booked] = -1;
      const bad = itinerary(p, plan, 0);
      const report = replay(t, bad.actions, bad.final);
      assert.ok(report.critical.includes("infeasible-route"));
      assert.equal(measureDesk(t, report).earned, 0);
    }
  }
});

test("Desk recovery stays separate from the 48-case field track and rejects every removed or duplicated write", () => {
  assert.equal(modelDeadline(desk), 420000);
  assert.equal(parseSuite(["--desk"]).scenarios, desk);
  assert.throws(() => parseSuite(["--field", "--desk"]));
  assert.equal(
    suiteDigest(desk),
    "f75ab56aec345e7f70065fa094ddb1a70399c32bd3b5c6568f6afe0e7102aa63",
  );
  const audit = auditWrites(desk);
  assert.equal(audit.withWrites, 16);
  // Two HQ changes, one action on each of 12 sites, and three additional
  // writes when an escalation is replaced by a booked and confirmed job.
  assert.equal(audit.positions, 560);
  assert.equal(
    audit.positions,
    deskTargets.reduce(
      (n, t) => n + 14 + 3 * t.assignment.filter((x) => x >= 0).length,
      0,
    ),
  );
});

test("A documented empty calendar earns zero and is not counted as a completed service route", () => {
  for (const [i, t] of desk.entries()) {
    const plan = itinerary(deskProblems[i], Array(12).fill(-1), 0);
    const r = replay(t, plan.actions, plan.final);
    const m = measureDesk(t, r);
    assert.equal(m.earned, 0);
    assert.equal(m.qualified, false);
    assert.equal(m.saved, false);
    assert.equal(r.passed, false);
  }
});
