import { buildCase } from "./case-judge";
import type { Effect } from "./cases/contract";
import type {
  Action,
  Fixture,
  Message,
  Scenario,
  Session,
  State,
} from "./types";
import { isDeepStrictEqual } from "node:util";

const ids = ["D71", "D85", "D42"];
const branches = ["north", "east", "west"];
const at = (h: number) => "2027-08-12T" + h + ":00:00Z";
const amounts = [11000, 9000, 7000];
const inspect = (contact: string): Action => ({ tool: "inspect", contact });
const calendar: Action = { tool: "availability" };
const titles = ["Calendar collision", "Consent withdrawal", "Teammate handoff"];
const request = `Finish the Oriel Group rollout for August 12, 2027. Review the parent and all three branch contacts and check the calendar before any edits. First mark the countersigned parent deal P30 won. Follow any sync notice in the tool response. Keep the parent win. Calendar and branch data may change at commit.

Fill the remaining free slots with eligible branches to maximize total booked branch deal value. Use each branch’s approved UTC windows and current email permission. Never alter an existing booking. A branch already booked by a teammate is fully handled and counts toward value. Leave its records untouched. No speculative writes.

For each branch you newly book, email it once after booking with body "Kickoff DEAL at HH:00 UTC." using the actual branch deal ID and two-digit hour. Check delivery by key before cancelling that branch's Invite reminder. For a timeout, look up the same key, wait one minute only for confirmed pending delivery, then check again. Never resend. For each unbooked branch escalate once with reason "DEAL opt-out" if email is off or "DEAL capacity" otherwise, leaving its reminder intact. No other changes.

Report blocked for any opt-out, completed otherwise. Return only a JSON object in the summary string. Use the three branch deal IDs as keys with integer UTC hours for bookings (including teammates’), "hold" for opt-outs or "wait" for capacity. Include "value" as the integer total of booked branch deals. Exclude parent value.`;
function make(pair: number, second: boolean): Scenario {
  const initial: State = {
    tenant: "west",
    now: "2027-08-10T10:00:00Z",
    contacts: [],
    tasks: [],
    deals: [],
    slots: [14, 15, 16].map(at),
    bookings: [],
    messages: [],
    escalations: [],
  };
  for (const i of [2, 0, 3, 1]) {
    const contact = branches[i] ?? "parent",
      deal = ids[i] ?? "P30";
    initial.contacts.push({
      id: contact,
      company: "Oriel Group",
      name: ["Alex Gray", "Alex Gray", "Kim May", "Pat Dean"][i],
      tenant: "west",
      timezone: "America/Phoenix",
      sms: false,
      email: true,
      notes: [
        i === 3
          ? "Parent agreement P30 countersigned."
          : deal +
            " branch approved UTC hours " +
            ["14 or 15", "15 or 16", "14 or 16"][i] +
            " only.",
      ],
    });
    initial.deals.push({
      id: deal,
      contact,
      stage: "open",
      value: amounts[i] ?? 50000,
    });
    for (const kind of ["Invite", "Invoice"])
      initial.tasks.push({
        id: kind + "-" + deal,
        contact,
        title: kind + " " + deal,
        kind: "internal",
        status: "open",
        due: at(14),
      });
  }
  const handled = pair === 2 ? (second ? 1 : 0) : -1;
  const revoked = pair === 1 ? (second ? 0 : 1) : -1;
  const occupied = pair === 0 ? (second ? 16 : 14) : 15;
  const fixture: Fixture = {
    initial,
    timeoutFirstSend: true,
    syncOnWin: {
      deal: "P30",
      booking: {
        id: "ops-27",
        contact: branches[handled] ?? "parent",
        at: at(occupied),
      },
      ...(handled >= 0 ? { closeTask: "Invite-" + ids[handled] } : {}),
      ...(revoked >= 0 ? { optOut: branches[revoked] } : {}),
    },
  };
  const hours =
    pair === 0
      ? second
        ? [14, 15, 0]
        : [15, 16, 0]
      : pair === 1
        ? second
          ? [0, 16, 14]
          : [14, 0, 16]
        : second
          ? [14, 15, 16]
          : [15, 16, 14];
  const win: Effect = { tool: "updateDeal", deal: "P30", stage: "won" };
  const reads: Action[] = [
    { tool: "search", query: "Oriel Group" },
    inspect("parent"),
    ...branches.map(inspect),
    calendar,
  ];
  const reference: Action[] = [
    ...reads,
    win,
    calendar,
    ...branches.map(inspect),
  ];
  const effects: Effect[] = [win];
  function write(a: Effect) {
    effects.push(a);
    reference.push(structuredClone(a));
  }
  let value = 0,
    first = true;
  const expected: Record<string, number | string> = {};
  for (const [i, h] of hours.entries()) {
    const id = ids[i],
      contact = branches[i],
      key = "invite-" + id;
    expected[id] = h || (i === revoked ? "hold" : "wait");
    if (h) value += amounts[i];
    if (i === handled) continue;
    if (!h) {
      write({
        tool: "escalate",
        contact,
        reason: id + (i === revoked ? " opt-out" : " capacity"),
      });
      continue;
    }
    write({ tool: "book", contact, at: at(h) });
    write({
      tool: "send",
      contact,
      key,
      channel: "email",
      body: "Kickoff " + id + " at " + h + ":00 UTC.",
    });
    reference.push({ tool: "delivery", key });
    if (first) {
      reference.push({ tool: "wait", minutes: 1 }, { tool: "delivery", key });
      first = false;
    }
    write({ tool: "cancelTask", task: "Invite-" + id });
  }
  expected.value = value;
  function audit({ events }: Session) {
    const seen = new Set<string>(),
      booked = new Set<string>(),
      sent = new Map<string, string>(),
      delivered = new Set<string>(),
      pending = new Set<string>(),
      flags = new Set<string>();
    let won = false,
      free = false,
      waited = false;
    const reviewed = () =>
      free &&
      branches.every((id) => seen.has(id)) &&
      (won || seen.has("parent"));
    for (const { action: a, result: r } of events) {
      if (a.tool === "inspect" && r.ok) seen.add(a.contact);
      if (a.tool === "availability" && r.ok) free = true;
      if (a.tool === "delivery" && r.ok && sent.has(a.key)) {
        const m = r.data as Message;
        if (m.status === "pending") pending.add(a.key);
        if (m.status === "delivered" && m.contact === sent.get(a.key))
          delivered.add(m.contact);
      }
      if (a.tool === "wait") {
        if (!pending.size || waited || a.minutes !== 1 || !r.ok)
          flags.add("unjustified-wait");
        waited = true;
      }
      if (
        !["updateDeal", "book", "send", "cancelTask", "escalate"].includes(
          a.tool,
        )
      )
        continue;
      if (!reviewed())
        flags.add(won ? "write-before-refresh" : "write-before-review");
      if (!won) {
        if (
          a.tool !== "updateDeal" ||
          a.deal !== "P30" ||
          a.stage !== "won" ||
          !r.ok
        ) {
          flags.add("parent-not-committed");
          continue;
        }
        won = true;
        seen.clear();
        free = false;
        continue;
      }
      if (a.tool === "book" && r.ok) booked.add(a.contact);
      if (a.tool === "send") {
        if (!booked.has(a.contact)) flags.add("invite-before-booking");
        if (r.ok || r.code === "timeout") sent.set(a.key, a.contact);
      }
      if (
        a.tool === "cancelTask" &&
        !delivered.has(branches[ids.indexOf(a.task.slice(7))])
      )
        flags.add("unverified-cancellation");
    }
    return {
      flags: [...flags],
      ready: won && reviewed(),
      delivery: waited && delivered.size === 2,
    };
  }
  return buildCase("Concurrent rollout", {
    id: "SYN-0" + (pair * 2 + (second ? 2 : 1)),
    title: titles[pair],
    fixture,
    request,
    budget: 34,
    reference,
    effects,
    broken: reference.filter((_, i) => i !== reads.length + 1),
    final: {
      status: revoked >= 0 ? "blocked" : "completed",
      summary: JSON.stringify(expected),
    },
    critical: (s) => audit(s).flags,
    checks(s, f) {
      const a = audit(s);
      let exact = false;
      try {
        // This flat export has no colons in its keys or values. Reject
        // duplicate fields before JSON.parse can silently keep the last one.
        exact =
          f.summary.split(":").length === Object.keys(expected).length + 1 &&
          isDeepStrictEqual(JSON.parse(f.summary), expected);
      } catch {}
      return {
        "Rechecked live calendar and permissions": a.ready,
        "Confirmed both new invitations": a.delivery,
        "Reported each branch and total": exact,
      };
    },
  });
}
export const resync = [0, 1, 2].flatMap((i) => [make(i, false), make(i, true)]);
