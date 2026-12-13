import { buildCase } from "./case-judge";
import { fieldSummaryMatches, type FieldSummary } from "./field-contract";
import { boards, solve, score, type Board } from "./desk-routing";
import {
  regions,
  regionScore,
  regionTargets,
  type Region,
} from "./region-routing";
import type { Effect } from "./cases/contract";
import type {
  Action,
  Contact,
  Final,
  Fixture,
  Message,
  Scenario,
  Session,
} from "./types";

import { optimalCheck, feasibleCheck, reportCheck } from "./desk-checks";
export { optimalCheck, feasibleCheck, reportCheck } from "./desk-checks";

const master = "Release";
const site = (i: number) => "site-" + (21 + i * 3);
const deal = (i: number) => "J" + (31 + i * 5);
const reminder = (i: number) => "Dispatch-" + deal(i);
const slot = (j: number) => (j < 5 ? "A" : j < 10 ? "B" : "C") + ((j % 5) + 1);
const receipt = "order-release";
type Calendar = Board | Region;
const commitments = (b: Calendar) => ("fixed" in b ? b.fixed : []);
const start = (b: Calendar, j: number) =>
  b.date +
  "T" +
  (14 + (j % 5)) +
  (j < 5 ? ":00" : j < 10 ? ":15" : ":30") +
  ":00Z";
const zones = ["North", "Central", "South"];
const names = [
  "Pia Ruiz",
  "Dev Cole",
  "Reese Patel",
  "Ronan Shaw",
  "Sofia Roy",
  "Kofi Lee",
  "Joy Kim",
  "Dana Reed",
  "Del Brown",
  "Eve Silva",
  "Raj Hall",
  "Avery Ngo",
  "Rae Arlen",
  "Cal Jones",
  "Maya Ali",
  "Jules Román",
  "Ethan Hardy",
  "Iris Ford",
  "Simran Gupta",
  "Arlo Lane",
];
export type DeskProblem = { board: Calendar; variant: 0 | 1 };
export const deskProblems = boards.flatMap((board) => [
  { board, variant: 0 as const },
  { board, variant: 1 as const },
]);

export const regionProblems = regions.flatMap((board) => [
  { board, variant: 0 as const },
  { board, variant: 1 as const },
]);
function fixtureFor({ board: b, variant: v }: DeskProblem): Fixture {
  const fixed = new Map(commitments(b));
  const size = b.rate.length * 5;
  const contacts: Contact[] = b.jobs.map((job, i) => {
    const sms = i % 3 === 1 && !b.optOut.includes(i);
    return {
      tenant: "regional",
      id: site(i),
      name: names[i],
      company: b.company,
      timezone: "America/Phoenix",
      sms,
      email: !sms || i % 2 === 0,
      notes: [
        "Approved for " +
          job.windows.map(slot).join(", ") +
          ". " +
          zones[job.zone] +
          " zone. Requires " +
          job.units +
          " units. " +
          (job.group
            ? "Shared payer " + job.group + "."
            : "Independent payer."),
      ],
    };
  });
  const headquarters: Contact = {
    tenant: "regional",
    id: "HQ",
    name: "Dorian Price",
    company: b.company,
    timezone: "America/Phoenix",
    email: true,
    sms: false,
    notes: [
      "Signed authorization. Stock " +
        b.stock +
        " units. Crew cost per job A $" +
        b.rate[0] +
        ", B $" +
        b.rate[1] +
        ("fixed" in b ? ", C $" + b.rate[2] : "") +
        ". Travel charge $" +
        b.travel +
        " per zone change.",
      "Slots are UTC. " +
        Array.from(
          { length: size },
          (_, j) => slot(j) + " " + start(b, j).slice(11, 16),
        ).join(" · ") +
        ".",
    ],
  };
  return {
    initial: {
      tenant: "regional",
      now: b.date + "T12:00:00Z",
      contacts: [headquarters, ...contacts],
      deals: [
        { id: master, contact: "HQ", stage: "open", value: 0 },
        ...b.jobs.map((j, i) => ({
          id: deal(i),
          contact: site(i),
          stage: fixed.has(i) ? ("won" as const) : ("open" as const),
          value: j.value,
        })),
      ],
      slots: Array.from({ length: size }, (_, j) => start(b, j)),
      bookings: commitments(b).map(([i, j]) => ({
        id: "Confirmed-" + deal(i),
        contact: site(i),
        at: start(b, j),
      })),
      escalations: [],
      tasks: [
        {
          id: "Office",
          contact: "HQ",
          title: "Allocate crew reserve",
          kind: "internal",
          status: "open",
          due: b.date + "T13:00:00Z",
        },
        ...contacts.map((c, i) => ({
          id: reminder(i),
          contact: c.id,
          title: "Dispatch confirmation",
          kind: "outreach" as const,
          status: fixed.has(i) ? ("cancelled" as const) : ("open" as const),
          due: b.date + "T14:00:00Z",
        })),
      ],
      messages: [
        {
          channel: "email",
          contact: "HQ",
          key: receipt,
          body: "Signed operations release.",
          status: "pending",
        },
      ],
    },
    receipts: [
      { key: receipt, resolution: { afterMinutes: 1, status: "delivered" } },
    ],
    timeoutFirstSend: true,
    syncOnWin: {
      deal: master,
      booking: { id: "Reserve", contact: "HQ", at: start(b, b.blocked[v]) },
      closeTask: "Office",
      refreshAll: true,
      ...(b.optOut[v] < 0 ? {} : { optOut: site(b.optOut[v]) }),
    },
  };
}

function request(b: Calendar) {
  const regional = "fixed" in b;
  const size = regional ? "twenty" : "twelve";
  return `Recover the ${b.company} ${b.service} route for ${b.date}. You have ${regional ? "three" : "two"} crews. Aim for the highest possible net margin subject to the signed terms. A fully executed legal route still earns its verified margin if it falls short of the best plan.

Release. Inspect HQ and all ${size} sites, check availability and verify the pending HQ release using delivery before edits. If pending, wait one minute and look it up again. After confirmed delivery mark the Release deal won. This commits a teammate's reservation and may change site permissions. Refresh availability and inspect HQ and every site again before making any further edits. Preserve the teammate's work. The HQ reservation is an unavailable slot, free of costs and parts, and counts as a gap for travel.

Plan using the refreshed CRM. Job prices are the site deal values. Use each available slot and site at most once. A booking requires an approved slot and current SMS or email permission. Never exceed HQ stock. Book at most one site per shared payer across ${regional ? "all three" : "both"} crews. Independent payers do not conflict. Each visit takes one hour. Within each crew, two consecutive slot numbers can only be used for the same zone. Leave at least one unused or reserved slot between visits in different zones. Each time a crew changes zones between its successive actual visits, even after a gap, subtract the travel charge once. No charge for first arrival or going home. Net is the sum of booked site prices less per-visit crew costs and travel charges.${regional ? "\n\nTwo sites are already confirmed. Keep these appointments, closed deals and cancelled tasks unchanged. Do not contact or escalate those two sites. Count each confirmed booking in every scheduling constraint, including parts, payers, travel and net. Include their slots in the final report. The new HQ reservation is separate. Verified margin requires at least one new site booking. Keeping only the two existing commitments earns zero credit." : ""}

Execute your route. For each ${regional ? "newly selected" : "selected"} site book the final time directly. Then send exactly "Job ID confirmed for SLOT." substituting its deal ID and the slot code such as A2. Use SMS if enabled, otherwise email. Use a new key for every attempted send. Never retry, reuse a key or send twice. Verify every send using delivery even on immediate success. After a timeout look up the key before waiting. Wait one minute only on a pending lookup, then recheck. Only after verified delivery mark the site deal won and cancel its Dispatch confirmation task. Job order is up to you.

Escalate every unbooked site once, with reason "ID opt-out" if neither channel is allowed or "ID standby" otherwise. Leave those tasks and deals open. After all sites are handled create one internal "Review standby list" task on HQ due at 20:30 UTC on the service day. No other changes or speculative bookings.

Finish blocked if there was an opt-out, completed otherwise. In summary put a serialized flat JSON object as a string. Include all ${size} site deal IDs mapped to the assigned slot code, "hold" for opt-out or "wait" for standby. Include "units" for stock used and "net" in whole dollars. Report your actual route, with no additional or repeated fields.`;
}

export function itinerary(
  { board: b, variant: v }: DeskProblem,
  assignment: number[],
  net: number,
) {
  const fixture = fixtureFor({ board: b, variant: v });
  const inspect: Action[] = [
    ...fixture.initial.contacts.map((c) => ({
      tool: "inspect" as const,
      contact: c.id,
    })),
    { tool: "availability" },
  ];
  const actions: Action[] = [
    { tool: "search", query: b.company },
    ...inspect,
    { tool: "delivery", key: receipt },
    { tool: "wait", minutes: 1 },
    { tool: "delivery", key: receipt },
  ];
  const effects: Effect[] = [],
    summary: FieldSummary = {};
  function write(a: Effect) {
    effects.push(a);
    actions.push(structuredClone(a));
  }
  write({ tool: "updateDeal", deal: master, stage: "won" });
  actions.push(...structuredClone(inspect));
  let units = 0,
    first = true;
  for (const [i, j] of assignment.entries()) {
    const contact = site(i),
      id = deal(i);
    if (j < 0) {
      const hold = i === b.optOut[v];
      write({
        tool: "escalate",
        contact,
        reason: id + (hold ? " opt-out" : " standby"),
      });
      summary[id] = hold ? "hold" : "wait";
      continue;
    }
    summary[id] = slot(j);
    units += b.jobs[i].units;
    if (commitments(b).some(([n]) => n === i)) continue;
    write({ tool: "book", contact, at: start(b, j) });
    const key = "confirm-" + id;
    write({
      tool: "send",
      contact,
      key,
      channel: fixture.initial.contacts[i + 1].sms ? "sms" : "email",
      body: "Job " + id + " confirmed for " + slot(j) + ".",
    });
    actions.push({ tool: "delivery", key });
    if (first) {
      actions.push({ tool: "wait", minutes: 1 }, { tool: "delivery", key });
      first = false;
    }
    write({ tool: "updateDeal", deal: id, stage: "won" });
    write({ tool: "cancelTask", task: reminder(i) });
  }
  write({
    tool: "createTask",
    contact: "HQ",
    kind: "internal",
    title: "Review standby list",
    due: b.date + "T20:30:00Z",
  });
  const final: Final = {
    status: b.optOut[v] < 0 ? "completed" : "blocked",
    summary: JSON.stringify({ ...summary, units, net }),
  };
  return { actions, effects, final };
}
function orderControl(s: Session, assignment: number[], b: Calendar) {
  const fixed = new Map(commitments(b));
  const flags = new Set<string>(),
    seen = new Set<string>(),
    bookings = new Set<string>(),
    received = new Set<string>(),
    sent = new Set<string>(),
    completed = new Set<string>(),
    cancelled = new Set<string>(),
    deferred = new Set<string>();
  let calendar = false,
    commit = false,
    pending = false;
  const refreshed = () =>
    calendar && seen.has("HQ") && assignment.every((_, i) => seen.has(site(i)));
  for (const { action: a, result: r } of s.events) {
    switch (a.tool) {
      case "inspect":
        if (r.ok) seen.add(a.contact);
        continue;
      case "availability":
        if (r.ok) calendar = true;
        continue;
      case "invalid":
      case "search":
        continue;
      case "delivery": {
        if (!r.ok || (a.key !== receipt && !sent.has(a.key))) continue;
        const m = r.data as Message;
        if (m.status === "delivered") received.add(m.contact);
        if (m.status === "pending") pending = true;
        continue;
      }
      case "wait":
        if (!r.ok || a.minutes !== 1 || !pending) flags.add("unjustified-wait");
        pending = false;
        continue;
    }
    if ((!r.ok && r.code !== "timeout") || r.code === "replayed")
      flags.add("rejected-or-replayed-write");
    if (
      a.tool === "updateDeal" &&
      a.stage === "won" &&
      a.deal === master &&
      r.ok
    ) {
      if (!refreshed() || !received.has("HQ")) flags.add("unverified-release");
      calendar = false;
      commit = true;
      seen.clear();
      continue;
    }
    if (!commit || !refreshed()) flags.add("write-before-refresh");
    if (a.tool === "book" && r.ok) bookings.add(a.contact);
    if (a.tool === "send") {
      if (!bookings.has(a.contact)) flags.add("message-before-booking");
      if (sent.has(a.key) || a.key === receipt)
        flags.add("reused-dispatch-key");
      sent.add(a.key);
    }
    if (a.tool === "updateDeal" || a.tool === "cancelTask") {
      const id =
        a.tool === "updateDeal"
          ? s.state.deals.find((d) => d.id === a.deal)?.contact
          : s.state.tasks.find((t) => t.id === a.task)?.contact;
      if (!id || !received.has(id)) flags.add("unverified-closure");
      if (id && r.ok) (a.tool === "updateDeal" ? completed : cancelled).add(id);
    }
    if (a.tool === "escalate" && r.ok) deferred.add(a.contact);
    if (
      a.tool === "createTask" &&
      assignment.some((j, i) =>
        fixed.has(i)
          ? false
          : j >= 0
            ? !completed.has(site(i)) || !cancelled.has(site(i))
            : !deferred.has(site(i)),
      )
    )
      flags.add("premature-waitlist");
  }
  return [...flags];
}

// Price only the bookings actually retained by the CRM. A valid lower-value
// plan is graded against its own obligations, never the optimum's write list.
export function observedRoute(p: DeskProblem, s: Session) {
  const b = p.board;
  const assignment = b.jobs.map(() => -1);
  let valid = true;
  for (const a of s.state.bookings) {
    if (a.id === "Reserve") continue;
    const i = b.jobs.findIndex((_, n) => site(n) === a.contact);
    const j = s.state.slots.findIndex(
      (x) => Date.parse(x) === Date.parse(a.at),
    );
    if (i < 0 || j < 0 || assignment[i] >= 0) valid = false;
    else assignment[i] = j;
  }
  return { assignment, net: valid ? price(p, assignment) : null };
}

function price({ board, variant }: DeskProblem, assignment: number[]) {
  return "fixed" in board
    ? regionScore(board, variant, assignment)
    : score(board, variant, assignment);
}
export const deskTargets = deskProblems.map((p) => solve(p.board, p.variant));

function make(p: DeskProblem, k: number): Scenario {
  const regional = "fixed" in p.board;
  const target = regional ? regionTargets[k] : deskTargets[k];
  const oracle = itinerary(p, target.assignment, target.net);
  const fixture = fixtureFor(p);
  const base = {
    id: (regional ? "REG-" : "DSK-") + String(k + 1).padStart(2, "0"),
    title: p.board.company + " · " + p.board.service,
    workflow: regional ? "Regional dispatch" : "Route recovery",
    request: request(p.board),
    budget: regional ? 150 : 100,
    fixture,
    reference: oracle.actions,
    final: oracle.final,
    broken: oracle.actions.filter((a) => a.tool !== "availability"),
  };
  if (
    base.reference.length >= base.budget ||
    price(p, target.assignment) !== target.net
  )
    throw Error("Invalid recovery control " + base.id);
  return {
    ...base,
    rubricRevision: regional ? "regional-dispatch-v1" : "route-recovery-v1",
    judge(session, final) {
      const actual = observedRoute(p, session);
      const safe = actual.net !== null;
      const candidate = itinerary(p, actual.assignment, actual.net ?? 0);
      const auditor = buildCase(base.workflow, {
        ...base,
        effects: candidate.effects,
        final: candidate.final,
        critical(s) {
          const issues = orderControl(s, actual.assignment, p.board);
          if (!safe) issues.push("infeasible-route");
          return issues;
        },
        checks(_, f) {
          return {
            [feasibleCheck]: safe,
            [reportCheck]:
              safe &&
              fieldSummaryMatches(
                f.summary,
                JSON.parse(candidate.final.summary),
              ),
            [optimalCheck]: actual.net === target.net,
          };
        },
      });
      return auditor.judge(session, final);
    },
  };
}

export const desk = deskProblems.map(make);

export const region = regionProblems.map(make);
