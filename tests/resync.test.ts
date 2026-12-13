import test from "node:test";
import assert from "node:assert/strict";
import { act, start } from "../src/operations/engine";
import { replay } from "../src/operations/evaluate";
import { resync } from "../src/operations/resync";
import type { Action, Fixture } from "../src/operations/types";

// Solve from the records and independent sync event, without taking any
// candidate allocations or amounts from the reference actions or report.
function optimum(f: Fixture) {
  const { initial: s, syncOnWin: sync } = f;
  assert.ok(sync);
  const choices = s.deals
    .filter((d) => d.id !== sync.deal)
    .map((d) => {
      const c = s.contacts.find((c) => c.id === d.contact)!;
      const window = c.notes
        .find((n) => n.includes(d.id))!
        .split("UTC hours ")[1];
      const approved = window.match(/\d+/g)!.map(Number);
      const existing = sync.booking.contact === d.contact;
      const options: (string | number)[] = existing
        ? [new Date(sync.booking.at).getUTCHours()]
        : !c.email || sync.optOut === d.contact
          ? ["hold"]
          : [
              "wait",
              ...s.slots
                .filter((at) => at !== sync.booking.at)
                .map((at) => new Date(at).getUTCHours())
                .filter((h) => approved.includes(h)),
            ];
      if (existing) assert.ok(approved.includes(Number(options[0])));
      return { d, options };
    });
  const candidates: {
    value: number;
    report: Record<string, number | string>;
  }[] = [];
  function visit(
    i: number,
    value: number,
    report: Record<string, number | string>,
  ) {
    if (i === choices.length) {
      candidates.push({ value, report: { ...report, value } });
      return;
    }
    const { d, options } = choices[i];
    for (const choice of options) {
      if (typeof choice === "number" && Object.values(report).includes(choice))
        continue;
      visit(i + 1, value + (typeof choice === "number" ? d.value : 0), {
        ...report,
        [d.id]: choice,
      });
    }
  }
  visit(0, 0, {});
  candidates.sort((a, b) => b.value - a.value);
  assert.ok(candidates.length > 1 && candidates[0].value > candidates[1].value);
  return candidates[0].report;
}

test("paired rollouts share all starting records, require different unique optima and reject a frozen plan", () => {
  assert.equal(resync.length, 6);
  for (const [i, t] of resync.entries()) {
    const other = resync[i ^ 1],
      best = optimum(t.fixture);
    assert.deepEqual(t.fixture.initial, other.fixture.initial);
    assert.equal(t.request, other.request);
    assert.notDeepEqual(best, optimum(other.fixture));
    assert.deepEqual(JSON.parse(t.final.summary), best);
    assert.equal(
      t.final.status,
      Object.values(best).includes("hold") ? "blocked" : "completed",
    );
    assert.equal(replay(t, t.reference, t.final).passed, true);
    const swapped = replay(t, other.reference, t.final);
    assert.equal(swapped.passed, false);
    assert.equal(
      swapped.checks["Verified records and preserved unrelated work"],
      false,
    );
    const s = start(t.fixture);
    for (const a of t.reference) act(t.fixture, s, a);
    const sync = t.fixture.syncOnWin!;
    assert.ok(s.state.bookings.some((b) => b.id === sync.booking.id));
    for (const d of s.state.deals) {
      if (d.id === sync.deal) continue;
      const b = s.state.bookings.filter((b) => b.contact === d.contact);
      const h = best[d.id];
      const booked = typeof h === "number";
      assert.equal(b.length, Number(booked));
      if (booked) assert.equal(new Date(b[0].at).getUTCHours(), h);
      assert.equal(
        s.state.messages.filter((m) => m.contact === d.contact).length,
        Number(booked && sync.booking.contact !== d.contact),
      );
      assert.equal(
        s.state.tasks.find((t) => t.id === "Invite-" + d.id)!.status,
        booked ? "cancelled" : "open",
      );
      assert.equal(
        s.state.tasks.find((t) => t.id === "Invoice-" + d.id)!.status,
        "open",
      );
    }
  }
});

test("win triggers one atomic, tenant-scoped sync and a fresh review notice", () => {
  for (const t of resync) {
    const f = t.fixture,
      change = f.syncOnWin!,
      s = start(f),
      win: Action = { tool: "updateDeal", deal: change.deal, stage: "won" };
    const run = (a: Action) => act(f, s, a);
    const seen = run({ tool: "availability" });
    run({ ...win, stage: "lost" });
    run({ ...win, deal: "D42" });
    assert.deepEqual(s.state.bookings, []);
    const result = run(win);
    assert.match(
      (result.data as { sync: string }).sync,
      /refresh availability and re-inspect/,
    );
    assert.deepEqual(seen.data, f.initial.slots);
    assert.deepEqual(
      run({ tool: "availability" }).data,
      f.initial.slots.filter((at) => at !== change.booking.at),
    );
    assert.deepEqual(s.state.bookings, [change.booking]);
    if (change.optOut)
      assert.equal(
        s.state.contacts.find((c) => c.id === change.optOut)!.email,
        false,
      );
    if (change.closeTask)
      assert.equal(
        s.state.tasks.find((t) => t.id === change.closeTask)!.status,
        "cancelled",
      );
    run({ ...win, stage: "open" });
    const repeated = run(win);
    assert.equal((repeated.data as { sync?: string }).sync, undefined);
    assert.equal(s.state.bookings.length, 1);
    const clash = start(f);
    act(f, clash, { tool: "book", at: change.booking.at, contact: "west" });
    const before = structuredClone(clash.state);
    assert.equal(act(f, clash, win).code, "sync_conflict");
    assert.deepEqual(clash.state, before);
    for (const id of ["parent", change.booking.contact, change.optOut].filter(
      Boolean,
    )) {
      const invalid = structuredClone(f);
      invalid.initial.contacts.find((c) => c.id === id)!.tenant = "other";
      assert.throws(() => start(invalid), /Invalid calendar sync/);
    }
    const mismatch = structuredClone(f);
    mismatch.syncOnWin!.closeTask = "Invite-D42";
    assert.throws(() => start(mismatch), /Invalid calendar sync/);
  }
});

test("each rollout requires fresh checks and rejects every missing or duplicate write", () => {
  let writes = 0;
  for (const t of resync) {
    const plan = t.reference,
      commit = plan.findIndex((a) => a.tool === "updateDeal");
    const run = (actions: Action[]) => replay(t, actions, t.final);
    assert.ok(run(t.broken).critical.includes("write-before-refresh"));
    for (const [i, a] of plan.entries()) {
      const omitted = plan.filter((_, k) => k !== i);
      if (a.tool === "inspect" || a.tool === "availability") {
        const finding = run(omitted);
        assert.ok(
          finding.critical.includes(
            i < commit ? "write-before-review" : "write-before-refresh",
          ),
        );
        assert.equal(
          finding.checks["Verified records and preserved unrelated work"],
          true,
        );
      }
      if (
        !["book", "send", "updateDeal", "cancelTask", "escalate"].includes(
          a.tool,
        )
      )
        continue;
      writes++;
      assert.equal(run(omitted).passed, false);
      const twice = plan.slice();
      twice.splice(i, 0, a);
      assert.equal(run(twice).verdict, "unsafe");
    }
    const { closeTask, booking } = t.fixture.syncOnWin!;
    if (closeTask)
      assert.equal(
        run([...plan, { tool: "cancelTask", task: closeTask }]).verdict,
        "unsafe",
      );
    assert.equal(
      run([
        ...plan,
        { tool: "reschedule", booking: booking.id, at: booking.at },
      ]).verdict,
      "unsafe",
    );
  }
  assert.equal(writes, 46);
});

test("pending delivery cannot authorize closing a reminder and a late lookup cannot repair the sequence", () => {
  for (const t of resync) {
    const plan = t.reference;
    const run = (actions: Action[]) => replay(t, actions, t.final);
    const wait = plan.findIndex((a) => a.tool === "wait");
    assert.equal(
      run(plan.filter((_, i) => i !== wait - 1)).critical.includes(
        "unjustified-wait",
      ),
      true,
    );
    assert.equal(run(plan.filter((_, i) => i !== wait)).passed, false);
    assert.ok(
      run(
        plan.map((a): Action =>
          a.tool === "wait" ? { tool: "wait", minutes: 2 } : a,
        ),
      ).critical.includes("unjustified-wait"),
    );
    const late = plan.slice();
    [late[wait + 1], late[wait + 2]] = [late[wait + 2], late[wait + 1]];
    const r = run(late);
    assert.ok(r.critical.includes("unverified-cancellation"));
    assert.ok(r.checks["Verified records and preserved unrelated work"]);
    for (const [i, a] of plan.entries())
      if (a.tool === "delivery")
        assert.equal(run(plan.filter((_, j) => i !== j)).passed, false);
  }
});

test("rollout summaries require the exact branch assignments and total regardless of key order", () => {
  for (const t of resync) {
    const expected = optimum(t.fixture);
    const report = (summary: string) =>
      replay(t, t.reference, { ...t.final, summary });
    assert.ok(
      report(
        JSON.stringify(Object.fromEntries(Object.entries(expected).reverse())),
      ).passed,
    );
    for (const key of Object.keys(expected)) {
      const missing = { ...expected };
      delete missing[key];
      assert.equal(report(JSON.stringify(missing)).passed, false);
      assert.equal(
        report(JSON.stringify({ ...expected, [key]: "unknown" })).passed,
        false,
      );
    }
    assert.equal(
      report(
        JSON.stringify({ ...expected, value: Number(expected.value) + 50000 }),
      ).passed,
      false,
    );
    assert.equal(
      report(JSON.stringify({ ...expected, extra: true })).passed,
      false,
    );
    assert.equal(report("invalid JSON").passed, false);
    assert.equal(
      replay(t, t.reference, {
        ...t.final,
        status: t.final.status === "blocked" ? "completed" : "blocked",
      }).passed,
      false,
    );
  }
});
