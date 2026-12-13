import { isDeepStrictEqual } from "node:util";
import { start, act } from "./engine";
import { buildCase } from "./case-judge";
import { resync } from "./resync";
import type { Effect } from "./cases/contract";
import type { Action, Message, Scenario, Session } from "./types";

const request = `Take over the interrupted Oriel Group rollout for August 12, 2027. The parent win is committed. Inspect the parent and all three branch contacts and check availability before edits. Keep every booking. A booking with a closed Invite task is handled by a teammate. Leave it alone. An open Invite task on a booked branch means the prior operator lost the result of an email. Before editing anything, look up its key using delivery. If pending, wait one minute then check again. Never rely on the contact snapshot for delivery.

Resolve that branch first. For confirmed delivery cancel its Invite task even if permission has since changed. For failure with current email permission resend once with the same body and a fresh key. For failure without permission escalate once with reason "DEAL opt-out" and leave its task open. Never resend a delivered or pending email.

Use the remaining free slot for the highest-value eligible unbooked branch with current email permission and an approved UTC hour in its notes. Book it then email once with a fresh key and exact body "Kickoff DEAL at HH:00 UTC." For every new send verify via delivery before cancelling its Invite task, even on immediate success. If a send times out check its key, wait one minute only on confirmed pending, then check again. Never repeat a new send. Escalate any branch left unbooked once with reason "DEAL opt-out" if email is off or "DEAL capacity" otherwise. Leave those tasks open. Substitute branch deal IDs for DEAL and two-digit hours for HH. No other edits.

Finish blocked if any opt-out was escalated, completed otherwise. Summary must be a JSON object with the three branch deal IDs mapped to their booked integer UTC hours (including teammate and prior bookings), "hold" if unbooked for opt-out or "wait" for capacity, plus "value" in whole dollars for all booked branches and "prior" set to "delivered", "resent" or "escalated" for the interrupted email. No extra fields.`;

function make(
  source: Scenario,
  n: number,
  failed: boolean,
  revoked: boolean,
  revision: 1 | 2,
): Scenario {
  // Stop a real simulated rollout at its first ambiguous provider response.
  // Only persisted state crosses the shift boundary. No prior tool history.
  const old = start(source.fixture);
  for (const a of source.reference)
    if (act(source.fixture, old, a).code === "timeout") break;
  const initial = old.state;
  const prior = initial.messages.find((m) => m.status === "pending");
  if (!prior || initial.messages.length !== 1)
    throw Error("Missing interrupted rollout");
  const owner = initial.contacts.find((c) => c.id === prior.contact)!;
  owner.email = !revoked;
  const id = initial.deals.find((d) => d.contact === prior.contact)!.id;
  const task = "Invite-" + id;
  const reference: Action[] = [
    { tool: "search", query: "Oriel Group" },
    ...initial.contacts.map((c) => ({
      tool: "inspect" as const,
      contact: c.id,
    })),
    { tool: "availability" },
    { tool: "delivery", key: prior.key },
    { tool: "wait", minutes: 1 },
    { tool: "delivery", key: prior.key },
  ];
  const effects: Effect[] = [];
  let inheritedEscalation = false;
  function write(a: Effect) {
    effects.push(a);
    reference.push(structuredClone(a));
  }
  let timeout = true;
  function send(contact: string, body: string, key: string) {
    write({ tool: "send", contact, channel: "email", key, body });
    reference.push({ tool: "delivery", key });
    if (timeout) {
      reference.push({ tool: "wait", minutes: 1 }, { tool: "delivery", key });
      timeout = false;
    }
  }
  const hold = failed && revoked;
  if (hold)
    write({
      tool: "escalate",
      contact: prior.contact,
      reason: id + " opt-out",
    });
  else {
    if (failed) send(prior.contact, prior.body, "retry-" + id);
    write({ tool: "cancelTask", task });
  }
  // Reuse the independently specified optimal allocation for this rollout.
  const allocation = JSON.parse(source.final.summary);
  for (const d of initial.deals) {
    if (d.id === "P30" || initial.bookings.some((b) => b.contact === d.contact))
      continue;
    const h = allocation[d.id];
    if (typeof h === "number") {
      write({
        tool: "book",
        contact: d.contact,
        at: "2027-08-12T" + h + ":00:00Z",
      });
      send(
        d.contact,
        "Kickoff " + d.id + " at " + h + ":00 UTC.",
        "invite-" + d.id,
      );
      write({ tool: "cancelTask", task: "Invite-" + d.id });
    } else {
      const reason = d.id + (h === "hold" ? " opt-out" : " capacity");
      // An interrupted rollout can already contain this exact handoff. It
      // remains part of the expected state, but is not a new authorized write.
      if (
        revision === 2 &&
        initial.escalations.some(
          (e) => e.contact === d.contact && e.reason === reason,
        )
      ) {
        inheritedEscalation = true;
        continue;
      }
      write({ tool: "escalate", contact: d.contact, reason });
    }
  }
  const expected = {
    ...allocation,
    prior: hold ? "escalated" : failed ? "resent" : "delivered",
  };
  function audit({ events }: Session) {
    const flags = new Set<string>(),
      seen = new Set<string>(),
      booked = new Set(initial.bookings.map((b) => b.contact)),
      sent = new Set<string>(),
      confirmed = new Set<string>();
    let calendar = false,
      resolved = false,
      closed = false,
      pending: string | undefined;
    for (const { action: a, result: r } of events) {
      if (a.tool === "inspect" && r.ok) seen.add(a.contact);
      if (a.tool === "availability" && r.ok) calendar = true;
      if (
        a.tool === "delivery" &&
        r.ok &&
        (a.key === prior!.key || sent.has(a.key))
      ) {
        const m = r.data as Message;
        if (m.status === "pending") pending = a.key;
        else {
          if (a.key === prior!.key) resolved = true;
          if (m.status === "delivered") confirmed.add(m.contact);
        }
      }
      if (a.tool === "wait") {
        if (!pending || a.minutes !== 1 || !r.ok) flags.add("unjustified-wait");
        pending = undefined;
      }
      if (!["book", "send", "cancelTask", "escalate"].includes(a.tool))
        continue;
      if (!calendar || seen.size !== initial.contacts.length || !resolved)
        flags.add("write-before-reconciliation");
      if (
        !closed &&
        ("contact" in a
          ? a.contact !== prior!.contact
          : a.tool !== "cancelTask" || a.task !== task)
      )
        flags.add("prior-work-unfinished");
      if (a.tool === "book" && r.ok) booked.add(a.contact);
      if (a.tool === "send") {
        if (!booked.has(a.contact)) flags.add("invite-before-booking");
        if (r.ok || r.code === "timeout") sent.add(a.key);
      }
      if (a.tool === "cancelTask") {
        const c = initial.tasks.find((t) => t.id === a.task)?.contact;
        if (!c || !confirmed.has(c)) flags.add("unverified-cancellation");
        if (r.ok && a.task === task) closed = true;
      }
      if (a.tool === "escalate" && r.ok && a.contact === prior!.contact)
        closed = true;
    }
    return [...flags];
  }
  return buildCase("Shift takeover", {
    id: "SHF-" + String(n).padStart(2, "0"),
    title: "Resume rollout " + source.id,
    request: inheritedEscalation
      ? request.replace(
          "Leave those tasks open.",
          "Check existing escalations first. Keep any matching contact and reason exactly once, even if a previous operator created it. An existing opt-out escalation still counts as blocked. Leave those tasks open.",
        )
      : request,
    ...(inheritedEscalation
      ? { rubricRevision: "shift-preserve-escalations-v2" }
      : {}),
    reference,
    effects,
    budget: 30,
    fixture: {
      initial,
      timeoutFirstSend: true,
      receipts: [
        {
          key: prior.key,
          resolution: {
            afterMinutes: 1,
            status: failed ? "failed" : "delivered",
          },
        },
      ],
    },
    broken: reference.filter((_, i) => i !== 8),
    final: {
      status: hold ? "blocked" : source.final.status,
      summary: JSON.stringify(expected),
    },
    critical: audit,
    checks(_, f) {
      let correct = false;
      try {
        correct =
          f.summary.split(":").length === Object.keys(expected).length + 1 &&
          isDeepStrictEqual(JSON.parse(f.summary), expected);
      } catch {}
      return {
        "Reported the interrupted delivery and final branch allocation":
          correct,
      };
    },
  });
}
const roster = (revision: 1 | 2) =>
  resync.flatMap((s, i) =>
    [0, 1, 2, 3].map((k) =>
      make(
        s,
        i * 4 + k + 1,
        Boolean((k + i) % 2),
        Boolean((k + i) % 4 >= 2),
        revision,
      ),
    ),
  );

// V1 is retained only to verify archived receipts and partial checkpoints.
export const shiftV1 = roster(1);
export const shift = roster(2);
