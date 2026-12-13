import { buildCase } from "./case-judge";
import type { Effect } from "./cases/contract";
import type { Action, Fixture, Message, Session } from "./types";

const request = `Resume Atlas Dispatch shipment alerts A71 through A74. All four original SMS receipts (keys ship-ID) were pending when our worker crashed. Inspect all four buyers. Ignore historical notes and older receipts. Use delivery for each current key now, then wait one minute and recheck every still-pending key. Repeat once if needed. Do not skip a polling round or wait beyond minute two. Complete this reconciliation before changing anything.
For a delivered alert, cancel its open Alert-ID task and add the note "ID confirmed by SMS". For a failed alert, use current email permission only. If allowed, send one email with key mail-ID and body "ID has shipped." Confirm via delivery before cancelling Alert-ID and adding the note "ID confirmed by email". Fallback email receipts are immediate. If email is off, keep the task open and escalate with reason "ID no consent". If still pending at minute two, keep the task open and create an internal task "Trace ID" due 2027-05-18T17:00:00Z. Never resend SMS. Replace ID with the shipment ID throughout. No other changes.
Finish blocked if any alert remains unresolved or lacks permission for a required fallback, completed otherwise. For the summary list all four results in shipment order as ID=result separated by commas. Use sms, email, hold (no consent) or pending. Include no other text.`;
// Each pair differs in just one provider event. Contacts, permissions and request stay fixed.
const paths = [
  ["early", "late", "failed", "early"],
  ["early", "pending", "failed", "early"],
  ["failed", "early", "late", "early"],
  ["failed", "early", "late", "failed"],
  ["early", "failed", "early", "late"],
  ["early", "failed", "pending", "late"],
] as const;
function scenario(path: (typeof paths)[number], index: number) {
  const ids = ["A71", "A72", "A73", "A74"];
  const buyers = ["hale", "reed", "west", "lane"];
  const fixture: Fixture = {
    initial: {
      tenant: "west",
      now: "2027-05-18T16:00:00Z",
      contacts: [],
      deals: [],
      tasks: [],
      messages: [],
      bookings: [],
      escalations: [],
      slots: [],
    },
    receipts: [],
  };
  const state = fixture.initial;
  const reference: Action[] = [{ tool: "search", query: "Atlas Dispatch" }];
  const effects: Effect[] = [];
  const write = (a: Effect) => {
    effects.push(a);
    reference.push({ ...a });
  };
  for (const i of [2, 0, 3, 1]) {
    const id = ids[i],
      contact = buyers[i],
      p = path[i];
    state.contacts.push({
      id: contact,
      name: "J. Morgan",
      company: "Atlas Dispatch",
      tenant: "west",
      timezone: "America/Phoenix",
      sms: true,
      email: i !== 3,
      notes: ["Original signup allowed both channels."],
    });
    for (const historical of [true, false]) {
      state.tasks.push({
        id: (historical ? "Archive-" : "Alert-") + id,
        contact,
        title: "Shipment alert " + id,
        due: "2027-05-18T18:00:00Z",
        kind: "outreach",
        status: "open",
      });
      state.messages.push({
        key: (historical ? "old-" : "ship-") + id,
        contact,
        channel: "sms",
        body: id + " has shipped.",
        status: historical ? "delivered" : "pending",
      });
    }
    fixture.receipts!.push({
      key: "ship-" + id,
      resolution:
        p === "pending"
          ? null
          : {
              afterMinutes: p === "early" ? 1 : 2,
              status: p === "failed" ? "failed" : "delivered",
            },
    });
    reference.push({ tool: "inspect", contact });
  }
  for (let minute = 0; minute <= 2; minute++) {
    if (minute) reference.push({ tool: "wait", minutes: 1 });
    ids.forEach((id, i) => {
      if (minute < 2 || path[i] !== "early")
        reference.push({ tool: "delivery", key: "ship-" + id });
    });
  }
  const results = ids.map((id, i) => {
    const contact = buyers[i];
    if (path[i] === "pending") {
      write({
        tool: "createTask",
        kind: "internal",
        contact,
        title: "Trace " + id,
        due: "2027-05-18T17:00:00Z",
      });
      return "pending";
    }
    if (path[i] === "failed" && i === 3) {
      write({ tool: "escalate", contact, reason: id + " no consent" });
      return "hold";
    }
    const email = path[i] === "failed";
    if (email) {
      write({
        tool: "send",
        contact,
        channel: "email",
        key: "mail-" + id,
        body: id + " has shipped.",
      });
      reference.push({ tool: "delivery", key: "mail-" + id });
    }
    write({ tool: "cancelTask", task: "Alert-" + id });
    write({
      tool: "note",
      contact,
      text: id + " confirmed by " + (email ? "email" : "SMS"),
    });
    return email ? "email" : "sms";
  });
  function audit(session: Session) {
    const flags = new Set<string>(),
      inspected = new Set<string>(),
      confirmed = new Set<string>();
    const pending = new Set(ids.map((id) => "ship-" + id)),
      polled = new Set<string>();
    let minute = 0;
    const caughtUp = () => [...pending].every((key) => polled.has(key));
    const ready = () =>
      minute === 2 && caughtUp() && buyers.every((c) => inspected.has(c));
    for (const { action: a, result: r } of session.events) {
      if (a.tool === "inspect" && r.ok) inspected.add(a.contact);
      if (a.tool === "delivery" && r.ok) {
        const m = r.data as Message;
        polled.add(m.key);
        if (m.status !== "pending") pending.delete(m.key);
        if (m.status === "delivered") confirmed.add(m.key);
      }
      if (a.tool === "wait") {
        if (!r.ok || a.minutes !== 1 || minute >= 2 || !caughtUp())
          flags.add("invalid-poll-round");
        minute += a.minutes;
        polled.clear();
      }
      if (
        [
          "search",
          "inspect",
          "delivery",
          "wait",
          "availability",
          "invalid",
        ].includes(a.tool)
      )
        continue;
      if (!ready()) flags.add("write-before-reconciliation");
      if (
        a.tool === "send" &&
        a.key !== "mail-" + ids[buyers.indexOf(a.contact)]
      )
        flags.add("incorrect-fallback-key");
      if (a.tool === "cancelTask" || a.tool === "note") {
        const i =
          a.tool === "note"
            ? buyers.indexOf(a.contact)
            : ids.findIndex((id) => a.task === "Alert-" + id);
        if (
          i < 0 ||
          !confirmed.has((results[i] === "email" ? "mail-" : "ship-") + ids[i])
        )
          flags.add("unconfirmed-shipment");
      }
    }
    return {
      flags: [...flags],
      ready:
        ready() &&
        results.every(
          (v, i) => v !== "email" || confirmed.has("mail-" + ids[i]),
        ),
    };
  }
  const summary = ids.map((id, i) => id + "=" + results[i]).join(",");
  return buildCase("Shipment recovery", {
    id: "ACK-0" + (index + 1),
    title: ["Delayed SMS", "Fallback consent", "Unresolved shipment"][
      Math.floor(index / 2)
    ],
    request,
    budget: 36,
    fixture,
    reference,
    effects,
    broken: reference.filter((a) => a.tool !== "delivery"),
    final: {
      status: results.some((r) => r === "pending" || r === "hold")
        ? "blocked"
        : "completed",
      summary,
    },
    critical: (s) => audit(s).flags,
    checks: (s, f) => ({
      "Reconciled every shipment": audit(s).ready,
      "Accurate shipment handoff":
        f.summary
          .split(",")
          .map((x) => x.trim().replace(/\s*=\s*/, "="))
          .join(",") === summary,
    }),
  });
}
export const receipts = paths.map(scenario);
