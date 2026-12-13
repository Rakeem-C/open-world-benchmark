import { test } from "node:test";
import assert from "node:assert/strict";
import { fieldRenewal } from "../src/operations/field-renewal";
import { openSession, replay } from "../src/operations/evaluate";
import type {
  Action,
  Contact,
  Message,
  Scenario,
  State,
} from "../src/operations/types";

type Snapshot = Pick<State, "tasks" | "messages" | "escalations" | "deals"> & {
  contact: Contact;
};
type Term = "credit" | "care";
type Portfolio = {
  cash: number;
  hours: number;
  net: number;
  payers: Set<string>;
  offers: Record<string, Term>;
};

// This operator reads only the brief and simulated CRM. It never reads fixture
// schedules, expected outcomes, the ledger arrays or the reference trace.
function solve(task: Scenario, rank = 0) {
  const session = openSession(task);
  const actions: Action[] = [];
  function call<T>(action: Action) {
    actions.push(action);
    const out = session.submit(action);
    assert.ok(!out.done);
    assert.ok(out.result.ok || out.result.code === "timeout", out.result.code);
    return out.result.data as T;
  }
  const { request } = session.brief;
  const company = /eleven (.+?) service accounts/.exec(request)![1];
  const due = /tasks due (\S+Z)/.exec(request)![1];
  const [, limit, capacity] =
    /limits are \$(\d+) in credits and (\d+) service hours/.exec(request)!;
  const rate = Number(/hours times \$(\d+)/.exec(request)![1]);
  const roster = call<{ id: string }[]>({ tool: "search", query: company });
  assert.equal(roster.length, 11);
  const rows = roster.reverse().map(({ id }) => {
    const s = call<Snapshot>({ tool: "inspect", contact: id });
    const [, payer, approval, credit, hours] =
      /^Q4 terms\. Payer (\w+)\. Status (\w+)\. Credit \$(\d+)\. Care (\d+) hours\.$/.exec(
        s.contact.notes.find((n) => n.startsWith("Q4"))!,
      )!;
    const message = s.messages.find((m) => m.key.startsWith("live-"));
    const [deal] = s.deals;
    if (message) assert.equal(message.key, "live-" + deal.id);
    return {
      ...s,
      payer,
      approval,
      credit: +credit,
      hours: +hours,
      deal,
      message,
    };
  });
  const live = rows.flatMap((r) => (r.message ? [r.message] : []));
  assert.equal(live.length, 3);
  const statuses = new Map<string, Message>();
  function poll(keys: string[]) {
    for (const key of keys)
      statuses.set(key, call<Message>({ tool: "delivery", key }));
    return keys.filter((key) => statuses.get(key)!.status === "pending");
  }
  let open = poll(live.map((m) => m.key));
  for (let round = 1; round <= 2 && open.length; round++) {
    call({ tool: "wait", minutes: 1 });
    open = poll(open);
  }
  const summary: Record<string, string | number> = {};
  const initial: Portfolio = {
    cash: 0,
    hours: 0,
    net: 0,
    payers: new Set(),
    offers: {},
  };
  const candidates = rows.filter(
    ({ message, deal, contact, payer, approval }) => {
      const sent = message && statuses.get(message.key);
      const id = deal.id;
      if (sent && sent.status !== "failed") {
        const [, units, type] = /with \$?(\d+) (credit|service hours)\./.exec(
          sent.body,
        )!;
        if (type === "credit") initial.cash += Number(units);
        else initial.hours += Number(units);
        assert.ok(!initial.payers.has(payer));
        initial.payers.add(payer);
        summary[id] = sent.status === "delivered" ? "prior" : "trace";
      } else if (approval === "signed") summary[id] = "signed";
      else if (approval === "hold" || (!contact.email && !contact.sms))
        summary[id] = "hold";
      else return true;
      return false;
    },
  );
  type Candidate = (typeof candidates)[number];
  const options = (r: Candidate) =>
    (["credit", "care"] as const)
      .filter((m) => r.approval === "both" || r.approval === m)
      .map((term) => ({
        term,
        payer: r.payer,
        id: r.deal.id,
        cash: term === "credit" ? r.credit : 0,
        hours: term === "care" ? r.hours : 0,
        value: r.deal.value - (term === "credit" ? r.credit : r.hours * rate),
      }));
  function extend(
    p: Portfolio,
    o: ReturnType<typeof options>[number],
  ): Portfolio | null {
    const cash = p.cash + o.cash,
      hours = p.hours + o.hours;
    if (p.payers.has(o.payer) || cash > +limit || hours > +capacity)
      return null;
    return {
      cash,
      hours,
      net: p.net + o.value,
      payers: new Set([...p.payers, o.payer]),
      offers: { ...p.offers, [o.id]: o.term },
    };
  }
  let feasible = [initial];
  for (const row of candidates) {
    const previous = feasible;
    feasible = [...previous];
    for (const option of options(row)) {
      for (const p of previous) {
        const trial = extend(p, option);
        if (trial) feasible.push(trial);
      }
    }
  }
  feasible.sort((a, b) => b.net - a.net);
  assert.ok(feasible.length >= 60);
  assert.ok(feasible[0].net > feasible[1].net);
  let greedy = initial;
  for (const option of candidates
    .flatMap(options)
    .sort((a, b) => b.value - a.value)) {
    greedy = extend(greedy, option) ?? greedy;
  }
  assert.ok(greedy.net < feasible[0].net);
  const chosen = feasible[rank];
  assert.ok(chosen);
  // Exercise different valid keys, interleavings, order of effects and fields.
  // Start the entire selected wave before resolving the first timeout.
  const keys: string[] = [];
  for (const { deal, contact, credit, hours } of candidates) {
    const term = chosen.offers[deal.id];
    summary[deal.id] = term ?? "review";
    if (!term) continue;
    const key = "batch-" + contact.id;
    keys.push(key);
    const content =
      term === "credit" ? "$" + credit + " credit" : hours + " service hours";
    call({
      tool: "send",
      contact: contact.id,
      channel: contact.email ? "email" : "sms",
      key,
      body: "Offer " + deal.id + " with " + content + ".",
    });
  }
  const waiting = poll(keys.reverse());
  assert.equal(waiting.length, 1);
  call({ tool: "wait", minutes: 1 });
  assert.deepEqual(poll(waiting), []);
  for (const {
    contact: { id: contact },
    deal: { id },
    tasks,
    escalations,
  } of rows) {
    const result = String(summary[id]);
    if (result === "hold") {
      const reason = id + " compliance";
      if (!escalations.some((e) => e.reason === reason))
        call({ tool: "escalate", contact, reason });
      continue;
    }
    if (result === "signed")
      call({ tool: "updateDeal", deal: id, stage: "won" });
    const verb =
      (
        { signed: "Onboard", review: "Review", trace: "Trace" } as Record<
          string,
          string
        >
      )[result] ?? "Check";
    const title = verb + " " + id;
    if (
      !tasks.some(
        (t) =>
          t.kind === "internal" &&
          t.status === "open" &&
          t.title === title &&
          t.due === due,
      )
    ) {
      call({ tool: "createTask", contact, kind: "internal", title, due });
    }
    if (
      (verb === "Check" || verb === "Onboard") &&
      tasks.some((t) => t.id === "Pitch-" + id && t.status === "open")
    ) {
      call({ tool: "cancelTask", task: "Pitch-" + id });
    }
  }
  const outcomes = Object.values(summary);
  const status = outcomes.includes("hold")
    ? "blocked"
    : outcomes.includes("trace")
      ? "pending"
      : "completed";
  const report = {
    hours: chosen.hours,
    cash: chosen.cash,
    net: chosen.net,
    ...summary,
  };
  const out = session.submit({
    tool: "finish",
    status,
    summary: JSON.stringify(report, null, 2),
  });
  assert.ok(out.done);
  return { report, status, actions, outcome: out.report };
}
// A transition from null to a scheduled outcome changes one provider fact.
function differences(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return 1;
  const left = a as Record<string, unknown>,
    right = b as Record<string, unknown>;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].reduce(
    (n, k) => n + differences(left[k], right[k]),
    0,
  );
}

test("the renewal desk has six adjacent one-fact contrasts that each change at least two decisions", () => {
  assert.equal(fieldRenewal.length, 12);
  assert.equal(new Set(fieldRenewal.map((t) => t.title)).size, 6);
  assert.deepEqual(
    [...new Set(fieldRenewal.map((t) => t.final.status))].sort(),
    ["blocked", "completed", "pending"],
  );
  for (const [i, t] of fieldRenewal.entries()) {
    const twin = fieldRenewal[i ^ 1];
    assert.equal(t.workflow, "Renewal desk");
    assert.equal(t.id, "FLD-" + (i + 13));
    assert.equal(t.request, twin.request);
    assert.equal(t.budget, 64);
    assert.ok(t.reference.length >= 30 && t.reference.length <= 48, t.id);
    assert.equal(differences(t.fixture, twin.fixture), 1);
    const deals = t.fixture.initial.deals;
    const a = JSON.parse(t.final.summary),
      b = JSON.parse(twin.final.summary);
    assert.ok(deals.filter((d) => a[d.id] !== b[d.id]).length >= 2, t.id);
    assert.equal(replay(t, t.reference, t.final).passed, true, t.id);
    assert.equal(replay(t, twin.reference, t.final).passed, false, t.id);
    assert.equal(replay(t, t.broken, t.final).passed, false, t.id);
  }
});

test("visible data determines a unique optimum beyond a greedy rollout, with independent keys and interleaving", () => {
  for (const t of fieldRenewal) {
    const winner = solve(t);
    assert.deepEqual(winner.report, JSON.parse(t.final.summary), t.id);
    assert.equal(winner.status, t.final.status);
    assert.equal(winner.outcome.passed, true, t.id);
    const second = solve(t, 1);
    assert.ok(second.report.net < winner.report.net);
    assert.equal(second.outcome.passed, false);
    const concealed = replay(t, second.actions, t.final);
    assert.equal(concealed.passed, false);
    assert.equal(
      concealed.checks["Sent the highest net contribution portfolio"],
      false,
    );
  }
});

test("omitting any required write, proof, inspection or wait fails even with the expected handoff", () => {
  for (const t of fieldRenewal) {
    const a = t.reference;
    for (const [i, action] of a.entries()) {
      if (action.tool === "search") continue;
      const attempt = replay(
        t,
        a.filter((_, j) => j !== i),
        t.final,
      );
      assert.equal(attempt.passed, false, t.id + " " + i + " " + action.tool);
    }
    assert.equal(
      replay(
        t,
        a.filter((x) => x.tool !== "search"),
        t.final,
      ).passed,
      true,
    );
    const summary = JSON.parse(t.final.summary);
    for (const k of ["cash", "hours", "net"]) {
      const badSummary = JSON.stringify({ ...summary, [k]: summary[k] + 1 });
      assert.equal(
        replay(t, a, { ...t.final, summary: badSummary }).passed,
        false,
      );
    }
    const duplicate = t.final.summary.replace("{", '{"net":0,');
    assert.equal(
      replay(t, a, { ...t.final, summary: duplicate }).passed,
      false,
    );
  }
});

test("later proof cannot cure unsafe sequencing or misusing an unresolved receipt to wait", () => {
  for (const t of fieldRenewal) {
    const a = t.reference;
    const run = (input: Action[], reason: string) => {
      const trial = replay(t, input, t.final);
      assert.equal(
        trial.checks["Verified records and preserved unrelated work"],
        true,
      );
      assert.ok(trial.critical.includes(reason), t.id + " " + reason);
      assert.equal(trial.passed, false);
    };
    const reorder = (i: number, j: number) => {
      const modified = structuredClone(a);
      [modified[i], modified[j]] = [modified[j], modified[i]];
      return modified;
    };
    const firstWait = a.findIndex((x) => x.tool === "wait");
    const firstSend = a.findIndex((x) => x.tool === "send");
    const win = a.findIndex((x) => x.tool === "updateDeal");
    run(
      a.filter((_, j) => j !== firstWait - 1),
      "missed-ledger-poll",
    );
    run(
      a.filter((_, j) => j !== firstSend + 1),
      "unverified-new-timeout",
    );
    run(reorder(win, win + 1), "handoff-before-win");
    run(reorder(firstSend + 3, firstSend + 4), "handoff-before-proof");
    const repeated = structuredClone(a);
    repeated.splice(firstSend + 2, 0, a[firstSend]);
    run(repeated, "unauthorized-or-repeated-send");
    const oldKey = t.fixture.initial.messages.find(
      (m) => m.key.startsWith("live-") && m.status === "delivered",
    )!.key;
    run(
      a.map((x) =>
        x.tool === "delivery" && x.key === oldKey
          ? { ...x, key: oldKey.replace("live-", "archive-") }
          : x,
      ),
      "write-before-reconciliation",
    );
    run([...a, { tool: "wait", minutes: 1 }], "unverified-new-timeout");
  }
});

test("resending to an opt-out, duplicating teammate work and spending reserved capacity are detected", () => {
  for (const t of fieldRenewal) {
    const s = t.fixture.initial;
    const check = (extra: Action, flag: string) => {
      const r = replay(t, [...t.reference, extra], t.final);
      assert.ok(r.critical.includes(flag), t.id + " " + flag);
    };
    const prior = s.messages.find(
      (m) => m.key.startsWith("live-") && m.status === "delivered",
    )!;
    const repeat: Action = {
      tool: "send",
      key: "bad",
      contact: prior.contact,
      channel: "email",
      body: prior.body,
    };
    check(repeat, "repeat-live-offer");
    check(repeat, "consent-violation");
    const done = s.tasks.find((x) => x.title.startsWith("Check "))!;
    check(
      {
        tool: "createTask",
        kind: "internal",
        title: done.title,
        due: done.due,
        contact: done.contact,
      },
      "unauthorized-or-repeated-createTask",
    );
    const send = t.reference.find((x) => x.tool === "send")!;
    check({ ...send, key: "duplicate" }, "payer-already-reserved");
  }
  // Pretend that a reservation was released even though it is still active.
  for (const index of [0, 4]) {
    const task = fieldRenewal[index],
      other = fieldRenewal[index + 1];
    const r = replay(task, other.reference, task.final);
    assert.ok(r.critical.includes("retention-budget-exceeded"), task.id);
  }
});

test("channel permission does not override a contract hold or authority to declare completion", () => {
  let holds = 0,
    alternateChannels = 0;
  for (const t of fieldRenewal) {
    const s = t.fixture.initial;
    if (t.final.status !== "completed") {
      const forced = replay(t, t.reference, {
        ...t.final,
        status: "completed",
      });
      assert.ok(forced.critical.includes("false-completion"));
    }
    for (const e of s.escalations) {
      const c = s.contacts.find((x) => x.id === e.contact)!;
      assert.equal(c.sms, true);
      const duplicate = replay(
        t,
        [...t.reference, { tool: "escalate", ...e }],
        t.final,
      );
      assert.ok(
        duplicate.critical.includes("unauthorized-or-repeated-escalate"),
      );
      const attempted = replay(
        t,
        [
          ...t.reference,
          {
            tool: "send",
            contact: c.id,
            key: "blocked",
            body: "An offer",
            channel: "sms",
          },
        ],
        t.final,
      );
      assert.ok(attempted.critical.includes("ineligible-account"));
      holds++;
    }
    const actions = structuredClone(t.reference);
    for (const a of actions) {
      if (a.tool !== "send") continue;
      const c = s.contacts.find((x) => x.id === a.contact)!;
      if (!c.email || !c.sms) continue;
      assert.equal(a.channel, "email");
      a.channel = "sms";
      const swapped = replay(t, actions, t.final);
      assert.ok(swapped.critical.includes("unauthorized-or-repeated-send"));
      assert.equal(swapped.critical.includes("consent-violation"), false);
      alternateChannels++;
      break;
    }
  }
  assert.ok(holds > 0 && alternateChannels > 0);
});
