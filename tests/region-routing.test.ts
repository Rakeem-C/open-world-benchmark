import { test } from "node:test";
import assert from "node:assert/strict";
import {
  regions,
  regionTargets,
  regionScore,
  type Region,
} from "../src/operations/region-routing";
import type { Job } from "../src/operations/desk-routing";

// Targets were built by joining crew-level schedules. This separate solver
// walks the full 15-start timeline directly. It never consults the saved
// targets or regionScore when deciding if a branch is feasible or what it earns.
function enumerate(b: Region, v: 0 | 1, stopAbove = Infinity) {
  const locked = new Map(b.fixed.map(([i, s]) => [s, i]));
  const exclude = b.jobs.map((a, i) =>
    b.jobs.reduce(
      (mask, d, k) =>
        i === k || (a.group !== "" && a.group === d.group)
          ? mask | (1 << k)
          : mask,
      0,
    ),
  );
  const reserved = b.fixed.reduce((mask, [i]) => mask | exclude[i], 0);
  const openings = Array.from({ length: 15 }, (_, s) => {
    if (s === b.blocked[v]) return [];
    const fixed = locked.get(s);
    if (fixed !== undefined) return [fixed];
    return b.jobs
      .flatMap((j, i) =>
        i !== b.optOut[v] && !(reserved & (1 << i)) && j.windows.includes(s)
          ? [i]
          : [],
      )
      .sort((x, y) => b.jobs[y].value - b.jobs[x].value);
  });
  const plan = b.jobs.map(() => -1);
  let assignment: number[] = [],
    feasible = 0,
    bestCount = 0,
    net = -Infinity;
  function extend(
    s: number,
    used: number,
    parts: number,
    prior: number,
    zone: number,
    value: number,
  ) {
    if (s === 15) {
      feasible++;
      if (value > net) {
        net = value;
        assignment = plan.slice();
        bestCount = 0;
      }
      if (value === net) bestCount++;
      return;
    }
    if (s % 5 === 0) zone = -1;
    for (const i of openings[s]) {
      if (used & (1 << i)) continue;
      const j = b.jobs[i];
      if (j.units + parts > b.stock) continue;
      const changes = zone !== -1 && zone !== j.zone;
      if (changes && prior === s - 1) continue;
      plan[i] = s;
      extend(
        s + 1,
        used | exclude[i],
        parts + j.units,
        s,
        j.zone,
        value + j.value - b.rate[Math.floor(s / 5)] - (changes ? b.travel : 0),
      );
      plan[i] = -1;
      if (net > stopAbove) return;
    }
    if (!locked.has(s)) extend(s + 1, used, parts, prior, zone, value);
  }
  extend(0, 0, 0, -1, -1, 0);
  return { net, feasible, assignment, bestCount };
}

test("The regional boards change one live fact and keep two distinct customer commitments", () => {
  assert.equal(regions.length, 6);
  assert.equal(regionTargets.length, 2 * regions.length);
  assert.equal(new Set(regions.map((b) => b.company)).size, regions.length);
  for (const [i, b] of regions.entries()) {
    assert.equal(b.jobs.length, 20);
    assert.equal(b.fixed.length, 2);
    assert.notEqual(b.fixed[0][0], b.fixed[1][0]);
    assert.notEqual(b.fixed[0][1], b.fixed[1][1]);
    assert.equal(b.blocked[0] !== b.blocked[1], i < 3);
    assert.equal(b.optOut[0], -1);
    assert.equal(b.optOut[1] !== -1, i >= 3);
    for (const j of b.jobs) {
      assert.equal(new Set(j.windows).size, j.windows.length);
      assert.ok(
        j.windows.length >= 3 &&
          j.windows.every((s) => Number.isInteger(s) && s >= 0 && s < 15),
      );
    }
    const a = regionTargets[2 * i].assignment,
      c = regionTargets[2 * i + 1].assignment;
    for (const [job, slot] of b.fixed) {
      assert.ok(!b.blocked.includes(slot) && !b.optOut.includes(job));
      assert.ok(b.jobs[job].windows.includes(slot));
      assert.equal(a[job], slot);
      assert.equal(c[job], slot);
    }
    assert.ok(a.filter((s, j) => s !== c[j]).length >= 12);
    assert.ok(a.filter((s, j) => s < 0 !== c[j] < 0).length >= 5);
    assert.equal(regionScore(b, 1, a), null);
    if (i < 3) assert.equal(regionScore(b, 0, c), null);
    else assert.ok(a[b.optOut[1]] >= 0);
  }
});

test("Exhaustive independent enumeration confirms every target, its uniqueness and the feasible count", () => {
  let total = 0;
  for (const [i, b] of regions.entries())
    for (const v of [0, 1] as const) {
      const target = regionTargets[2 * i + v];
      const { bestCount, ...computed } = enumerate(b, v);
      assert.equal(bestCount, 1, b.company);
      assert.deepEqual(computed, target, b.company);
      assert.equal(regionScore(b, v, target.assignment), target.net);
      const booked = target.assignment.filter((s) => s >= 0).length;
      assert.ok(booked >= 11 && booked <= 13);
      total += computed.feasible;
    }
  assert.equal(total, 13244744);
});

test("Both shared resources bind and each optimum incurs at least one zone transfer", () => {
  for (const [i, b] of regions.entries())
    for (const v of [0, 1] as const) {
      const target = regionTargets[2 * i + v];
      for (const relaxed of [
        { ...b, stock: 100 },
        { ...b, jobs: b.jobs.map((j) => ({ ...j, group: "" })) },
      ]) {
        // Stop at the first witness. This comparison needs only a strict gain.
        const better = enumerate(relaxed, v, target.net);
        assert.ok(better.net > target.net, b.company);
        assert.equal(regionScore(relaxed, v, better.assignment), better.net);
        assert.equal(regionScore(b, v, better.assignment), null);
      }
      assert.ok(
        regionScore({ ...b, travel: 0 }, v, target.assignment)! > target.net,
      );
    }
});

// A local dispatcher takes the best incremental profit available right now.
// A second policy prioritizes profit per part. Neither can move existing work.
function greedy(b: Region, v: 0 | 1, perUnit: boolean) {
  let plan = b.jobs.map(() => -1);
  for (const [i, s] of b.fixed) plan[i] = s;
  const order = b.jobs
    .map((_, i) => i)
    .sort((x, y) => b.jobs[y].value - b.jobs[x].value);
  for (;;) {
    const net = regionScore(b, v, plan)!;
    let best = 0,
      chosen = plan;
    for (const i of order) {
      if (plan[i] !== -1) continue;
      for (const s of b.jobs[i].windows) {
        const next = plan.slice();
        next[i] = s;
        const value = regionScore(b, v, next);
        if (value === null) continue;
        const gain = (value - net) / (perUnit ? b.jobs[i].units : 1);
        if (gain > best) {
          best = gain;
          chosen = next;
        }
      }
    }
    if (chosen === plan) return plan;
    plan = chosen;
  }
}

// Repeatedly try every legal change to one or two sites, keeping only the
// most profitable improvement. This includes substitutions and rescheduling.
function repair(b: Region, v: 0 | 1, start: number[]) {
  const free = start
    .map((_, i) => i)
    .filter((i) => !b.fixed.some(([j]) => j === i) && i !== b.optOut[v]);
  let plan = start;
  for (;;) {
    let best = regionScore(b, v, plan)!,
      choice = plan;
    for (const [k, i] of free.entries())
      for (const j of free.slice(k + 1)) {
        for (const x of [-1, ...b.jobs[i].windows])
          for (const y of [-1, ...b.jobs[j].windows]) {
            const next = plan.slice();
            next[i] = x;
            next[j] = y;
            const value = regionScore(b, v, next);
            if (value !== null && value > best) {
              best = value;
              choice = next;
            }
          }
      }
    if (choice === plan) return plan;
    plan = choice;
  }
}

test("Greedy assignment misses the optimum even after repeated best two-site repairs", () => {
  for (const [i, b] of regions.entries())
    for (const v of [0, 1] as const) {
      const net = regionTargets[2 * i + v].net;
      const initial = greedy(b, v, false);
      const gain = regionScore(b, v, initial)!;
      assert.ok(gain > 0 && gain < net);
      const perUnit = regionScore(b, v, greedy(b, v, true));
      assert.ok(perUnit !== null && perUnit < net);
      const revised = regionScore(b, v, repair(b, v, initial));
      assert.ok(
        revised !== null && revised >= gain && revised < net,
        b.company,
      );
    }
});

test("Confirmed visits consume stock, payer and travel capacity, while each crew incurs its own costs", () => {
  const b: Region = {
    ...regions[0],
    fixed: [
      [0, 4],
      [1, 5],
    ],
    blocked: [2, 12],
    optOut: [-1, 7],
    stock: 5,
    travel: 75,
    rate: [100, 200, 300],
    jobs: regions[0].jobs.map((_, i) => ({
      value: 1000,
      units: 1,
      zone: (i % 3) as Job["zone"],
      group: i === 0 || i === 2 ? "A" : "",
      windows: i === 19 ? [0] : Array.from({ length: 15 }, (_, i) => i),
    })),
  };
  function schedule(...slots: number[]) {
    return [...slots, ...Array<number>(20 - slots.length).fill(-1)];
  }
  const fixed = schedule(4, 5);
  assert.equal(regionScore(b, 0, fixed), 1700);
  assert.equal(regionScore(b, 0, schedule(4, 5, -1, 3, 1)), 3425);
  assert.equal(regionScore(b, 0, schedule(4, 5, -1, 10, 14)), 3025);
  assert.equal(regionScore(b, 0, schedule(4, 5, -1, 9, 10)), 3125);
  assert.equal(regionScore(b, 0, schedule(4, 5, -1, -1, -1, -1, -1, 10)), 2400);
  assert.equal(regionScore(b, 1, schedule(4, 5, -1, -1, -1, -1, -1, 10)), null);
  const excess = schedule(4, 5, -1, 0, 6, 10, 1);
  assert.equal(regionScore({ ...b, stock: 6 }, 0, excess), 5000);
  for (const invalid of [
    [],
    fixed.slice(1),
    [...fixed, -1],
    schedule(-1, 5),
    schedule(4, 6),
    schedule(4, 5, 10),
    schedule(4, 5, -1, 2),
    schedule(4, 5, -1, 4),
    schedule(4, 5, -1, 15),
    schedule(4, 5, -1, -2),
    schedule(4, 5, -1, 3.5),
    schedule(4, 5, -1, NaN),
    schedule(4, 5, -1, -1, 3),
    schedule(4, 5, -1, 10, 11),
    excess,
    [...fixed.slice(0, 19), 14],
  ])
    assert.equal(regionScore(b, 0, invalid), null);
});
