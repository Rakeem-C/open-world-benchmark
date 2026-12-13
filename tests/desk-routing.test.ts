import assert from "node:assert/strict";
import { test } from "node:test";
import {
  boards,
  score,
  solve,
  type Board,
  type Job,
} from "../src/operations/desk-routing";

// Independent search in job order. The product iterates slots and maintains
// incremental costs. Here a job is skipped or given one of its own starts.
// Price a completed calendar only after both crews are fully assigned.
function enumerate(
  b: Board,
  v: 0 | 1,
  observe: (assignment: number[], net: number) => void,
) {
  const calendar = Array<number>(10).fill(-1);
  const usedPayers = new Set<string>();
  let feasible = 0,
    net = -Infinity,
    bestCount = 0,
    assignment: number[] = [];
  function finish() {
    feasible++;
    let value = 0;
    for (const crew of [0, 1]) {
      const route = calendar
        .slice(crew * 5, crew * 5 + 5)
        .filter((i) => i !== -1);
      value -= route.length * b.rate[crew];
      route.forEach((i, k) => {
        value += b.jobs[i].value;
        if (k && b.jobs[route[k - 1]].zone !== b.jobs[i].zone)
          value -= b.travel;
      });
    }
    const route = b.jobs.map((_, i) => calendar.indexOf(i));
    if (value > net) {
      bestCount = 0;
      net = value;
      assignment = route;
    }
    if (value === net) bestCount++;
    observe(route, value);
  }
  function place(index: number, consumed: number) {
    if (index === b.jobs.length) {
      finish();
      return;
    }
    place(index + 1, consumed);
    const j = b.jobs[index];
    if (
      index === b.optOut[v] ||
      consumed + j.units > b.stock ||
      usedPayers.has(j.group)
    )
      return;
    if (j.group) usedPayers.add(j.group);
    const conflicts = (s: number) =>
      calendar[s] !== -1 && b.jobs[calendar[s]].zone !== j.zone;
    for (const s of j.windows) {
      if (s === b.blocked[v] || calendar[s] !== -1) continue;
      if ((s % 5 > 0 && conflicts(s - 1)) || (s % 5 < 4 && conflicts(s + 1)))
        continue;
      calendar[s] = index;
      place(index + 1, consumed + j.units);
      calendar[s] = -1;
    }
    if (j.group) usedPayers.delete(j.group);
  }
  place(0, 0);
  return { feasible, net, assignment, bestCount };
}

test("Eight service books change only the reserved hour or permission and require replanning across both crews", () => {
  assert.equal(boards.length, 8);
  assert.equal(new Set(boards.map((b) => b.company)).size, 8);
  for (const [i, b] of boards.entries()) {
    assert.equal(b.jobs.length, 12);
    assert.equal(new Set(b.jobs.map((j) => j.zone)).size, 3);
    assert.equal(b.optOut[0], -1);
    assert.equal(b.blocked[0] !== b.blocked[1], i < 4);
    assert.equal(b.optOut[1] !== -1, i >= 4);
    const payers = new Set(b.jobs.map((j) => j.group).filter(Boolean));
    assert.ok(payers.size >= 3);
    for (const p of payers)
      assert.ok(b.jobs.filter((j) => j.group === p).length > 1);
    for (const j of b.jobs) {
      assert.ok(
        j.windows.length >= 2 &&
          j.windows.every((s) => Number.isInteger(s) && s >= 0 && s <= 9),
      );
      assert.equal(j.windows.length, new Set(j.windows).size);
    }
    const a = solve(b, 0),
      c = solve(b, 1);
    assert.notEqual(a.net, c.net);
    assert.ok(a.assignment.filter((s, j) => s !== c.assignment[j]).length >= 6);
    assert.ok(
      a.assignment.filter((s, j) => s < 0 !== c.assignment[j] < 0).length >= 2,
    );
    if (i < 4) {
      assert.ok(a.assignment.includes(b.blocked[1]));
      assert.ok(c.assignment.includes(b.blocked[0]));
    } else assert.ok(a.assignment[b.optOut[1]] >= 0);
    assert.equal(score(b, 1, a.assignment), null);
    assert.notEqual(score(b, 0, c.assignment), a.net);
  }
});

test("An independent site search proves the unique optimum and count of legal calendars in each scenario", () => {
  let total = 0;
  for (const b of boards)
    for (const v of [0, 1] as const) {
      // A legal second-best plan must earn its actual value too.
      const { bestCount, ...expected } = enumerate(b, v, (plan, net) => {
        assert.equal(score(b, v, plan), net, b.company);
      });
      const actual = solve(b, v);
      assert.equal(bestCount, 1, b.company);
      assert.deepEqual(actual, expected, b.company);
      assert.equal(score(b, v, actual.assignment), expected.net);
      assert.ok(actual.feasible > 11000);
      const count = actual.assignment.filter((s) => s >= 0).length;
      assert.ok(count >= 6 && count <= 8);
      total += actual.feasible;
    }
  assert.equal(total, 333195);
});

// Three baselines run against the same constraints and never revise a
// commitment. A deal-value pass takes the earliest suitable UTC start.
// The other two recalculate the marginal value of each remaining opening.
function greedy(b: Board, v: 0 | 1, policy: "value" | "gain" | "per-unit") {
  const ranked = b.jobs
    .map((_, i) => i)
    .sort((i, k) => b.jobs[k].value - b.jobs[i].value);
  let a = b.jobs.map(() => -1),
    net = 0;
  if (policy === "value") {
    const start = (s: number) => (s % 5) * 60 + (s >= 5 ? 15 : 0);
    for (const i of ranked) {
      for (const s of [...b.jobs[i].windows].sort(
        (x, y) => start(x) - start(y),
      )) {
        const next = a.slice();
        next[i] = s;
        const value = score(b, v, next);
        if (value === null || value <= net) continue;
        net = value;
        a = next;
        break;
      }
    }
    return net;
  }
  for (;;) {
    let best = 0,
      candidate = a;
    for (const i of ranked) {
      if (a[i] !== -1) continue;
      for (const s of b.jobs[i].windows) {
        const next = a.slice();
        next[i] = s;
        const value = score(b, v, next);
        if (value === null) continue;
        const gain = (value - net) / (policy === "gain" ? 1 : b.jobs[i].units);
        if (gain > best) {
          candidate = next;
          best = gain;
        }
      }
    }
    if (candidate === a) return net;
    a = candidate;
    net = score(b, v, a)!;
  }
}

test("Stock, payer exclusivity and travel costs matter, and all three greedy policies miss in every book", () => {
  for (const b of boards)
    for (const v of [0, 1] as const) {
      const { net } = solve(b, v);
      for (const policy of ["value", "gain", "per-unit"] as const)
        assert.ok(net > greedy(b, v, policy), b.company + " / " + policy);
      assert.ok(solve({ ...b, stock: 100 }, v).net > net);
      assert.ok(solve({ ...b, travel: 0 }, v).net > net);
      assert.ok(
        solve({ ...b, jobs: b.jobs.map((j) => ({ ...j, group: "" })) }, v).net >
          net,
      );
    }
});

test("A gap, including a teammate hold, permits travel but still costs money. Crew boundaries reset the zone", () => {
  const b: Board = {
    ...boards[0],
    stock: 4,
    rate: [100, 200],
    travel: 75,
    blocked: [1, 3],
    optOut: [-1, 5],
    jobs: boards[0].jobs.map((_, i) => ({
      value: 1000,
      units: 1,
      group: i >= 6 ? "shared" : "",
      zone: (i % 3) as Job["zone"],
      windows: i === 11 ? [0] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    })),
  };
  function route(...slots: number[]) {
    return [...slots, ...Array<number>(12 - slots.length).fill(-1)];
  }
  assert.equal(score(b, 0, route()), 0);
  assert.equal(score(b, 0, route(0, 2)), 1725);
  assert.equal(score(b, 0, route(0, 4)), 1725);
  assert.equal(score(b, 0, route(0, 2, -1, 4)), 2550);
  assert.equal(score(b, 0, route(4, 5)), 1700);
  assert.equal(score(b, 0, route(2, -1, -1, 3)), 1800);
  assert.equal(score(b, 0, route(0, -1, -1, 2)), 1800);
  assert.equal(score(b, 1, route(-1, -1, -1, -1, -1, 4)), null);
  for (const invalid of [
    [],
    [...route(), -1],
    route(0.5),
    route(-2),
    route(NaN),
    route(10),
    route(1),
    route(2, 3),
    route(5, 6),
    route(0, 0),
    route(-1, -1, -1, -1, -1, -1, 0, 5),
    route(...Array<number>(11).fill(-1), 4),
    route(0, 5, 7, 2, -1, 8, -1, -1, -1, 4),
  ])
    assert.equal(score(b, 0, invalid), null);
});
