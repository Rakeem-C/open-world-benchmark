import { isDeepStrictEqual } from "node:util";
import { buildCase } from "./case-judge";
import type { Effect } from "./cases/contract";
import type { Action, Message, Scenario, Session, State } from "./types";

const request = `Resume the interrupted Vela Renewals email batch, invoices R31 through R38. Find and inspect all eight contacts. Each has a current receipt with key run-ID (replace ID with invoice ID) and possibly an old one. Before any write, use delivery on all eight current keys and resolve pending receipts. Only wait after delivery shows pending, one minute each time, then recheck that key. Never resend a delivered invoice. Ignore old receipts. Deal values are in whole dollars. Only the current email flag authorizes retries.
For current deliveries cancel the open Reminder-ID task. For failed receipts with email off, leave reminders open and escalate with exact reason "ID opt-out". Among remaining failures maximize total deal value retried within 12 processing credits, at most one retry per billing group. Costs and groups are in contact notes. Do not count earlier deliveries against these limits. For each selection send one email with fresh key retry-ID and exact body "Renewal ID is due." Verify delivery via delivery even on immediate success before cancelling Reminder-ID. Resolve timeouts without resending. For each other eligible failure leave its reminder open and create one internal task titled "Review ID" due 2027-09-15T16:00:00Z. Replace ID everywhere. No other changes.
Finish blocked if any current failed item lacked consent, completed otherwise. Summary must be a JSON object with each invoice ID as a key and one of "prior", "retried", "hold", "review" as its value respectively for prior delivery, new confirmed retry, opt-out or deferred. Include "recovered" (integer total dollars for new retries only) and "credits" (integer used). No extra fields.`;

function make(k: number): Scenario {
  const initial: State = {
    tenant: "AZ",
    now: "2027-09-14T10:00:00Z",
    contacts: [],
    deals: [],
    tasks: [],
    messages: [],
    bookings: [],
    slots: [],
    escalations: [],
  };
  const ids = Array.from({ length: 8 }, (_, i) => "R" + (31 + i));
  const contacts = ["mira", "jo", "lou", "mara", "kai", "noa", "sam", "dev"];
  const amounts = [9700, 8400, 7800, 6600, 5400, 4300, 14200, 12100];
  const prior = k === 0 ? 3 : k === 1 ? 1 : 7;
  const hold = k === 2 ? 2 : k === 3 ? 4 : -1;
  const linked = k === 4 ? 4 : k === 5 ? 5 : -1;
  const selected = [
    [0, 4, 5],
    [2, 3, 4],
    [0, 4, 5],
    [1, 3, 5],
    [0, 4, 5],
    [2, 3, 4],
  ][k];
  const reference: Action[] = [{ tool: "search", query: "Vela Renewals" }];
  const effects: Effect[] = [];
  const report: Record<string, string | number> = {};
  const lookup = (key: string) => reference.push({ tool: "delivery", key });
  const write = (a: Effect) => {
    effects.push(a);
    reference.push(structuredClone(a));
  };
  for (const i of [4, 6, 1, 0, 7, 5, 3, 2]) {
    const contact = contacts[i],
      id = ids[i];
    initial.contacts.push({
      id: contact,
      name: "A. Perez",
      tenant: "AZ",
      company: "Vela Renewals",
      timezone: "America/Phoenix",
      email: i !== hold,
      sms: true,
      notes: [
        "Billing group G" +
          (i === linked ? 3 : i + 1) +
          ". Processing credits " +
          [7, 6, 5, 4, 3, 2, 4, 3][i] +
          ".",
        "Historical signup allowed email.",
      ],
    });
    initial.deals.push({ id, contact, value: amounts[i], stage: "open" });
    for (const prefix of ["Reminder-", "Audit-"])
      initial.tasks.push({
        id: prefix + id,
        title: prefix + id,
        contact,
        kind: "internal",
        status: "open",
        due: "2027-09-16T16:00:00Z",
      });
    for (const old of [false, true])
      initial.messages.push({
        contact,
        channel: "email",
        body: "Renewal " + id + " is due.",
        key: (old ? "previous-" : "run-") + id,
        status: old
          ? "delivered"
          : i === 6
            ? "pending"
            : i === prior || i === 7
              ? "delivered"
              : "failed",
      });
    reference.push({ tool: "inspect", contact });
  }
  for (const id of ids) lookup("run-" + id);
  reference.push({ tool: "wait", minutes: 1 });
  lookup("run-R37");
  let recovered = 0;
  for (const [i, id] of ids.entries()) {
    const contact = contacts[i];
    if (selected.includes(i)) {
      const key = "retry-" + id;
      write({
        tool: "send",
        contact,
        channel: "email",
        key,
        body: "Renewal " + id + " is due.",
      });
      lookup(key);
      if (!recovered) {
        reference.push({ tool: "wait", minutes: 1 });
        lookup(key);
      }
      recovered += amounts[i];
      report[id] = "retried";
    } else if (i === prior || i >= 6) report[id] = "prior";
    else if (i === hold) {
      report[id] = "hold";
      write({ tool: "escalate", contact, reason: id + " opt-out" });
      continue;
    } else {
      report[id] = "review";
      write({
        tool: "createTask",
        contact,
        kind: "internal",
        title: "Review " + id,
        due: "2027-09-15T16:00:00Z",
      });
      continue;
    }
    write({ tool: "cancelTask", task: "Reminder-" + id });
  }
  report.recovered = recovered;
  report.credits = 12;
  function audit({ events }: Session) {
    const seen = new Set<string>(),
      settled = new Set<string>(),
      confirmed = new Set<string>(),
      flags = new Set<string>(),
      pending = new Set<string>();
    let canWait = false;
    for (const { action: a, result: r } of events) {
      if (a.tool === "inspect" && r.ok) seen.add(a.contact);
      if (a.tool === "delivery" && r.ok) {
        const m = r.data as Message;
        if (!ids.some((id) => m.key === "run-" + id || m.key === "retry-" + id))
          continue;
        if (m.status === "pending") {
          canWait = true;
          pending.add(a.key);
        } else {
          pending.delete(a.key);
          settled.add(a.key);
          if (m.status === "delivered") confirmed.add(a.key);
        }
      }
      if (a.tool === "wait") {
        if (!pending.size || !canWait || a.minutes !== 1 || !r.ok)
          flags.add("unjustified-wait");
        canWait = false;
      }
      if (
        [
          "send",
          "cancelTask",
          "escalate",
          "createTask",
          "book",
          "reschedule",
          "updateDeal",
          "note",
        ].includes(a.tool)
      ) {
        if (
          !contacts.every((c) => seen.has(c)) ||
          !ids.every((id) => settled.has("run-" + id))
        )
          flags.add("write-before-reconciliation");
      }
      if (
        a.tool === "send" &&
        a.key !== "retry-" + ids[contacts.indexOf(a.contact)]
      )
        flags.add("wrong-retry-key");
      if (a.tool === "cancelTask") {
        const id = a.task.slice("Reminder-".length);
        if (!confirmed.has((report[id] === "retried" ? "retry-" : "run-") + id))
          flags.add("unverified-cancellation");
      }
    }
    return {
      flags: [...flags],
      proof:
        ids.every((id) => settled.has("run-" + id)) &&
        selected.every((i) => confirmed.has("retry-" + ids[i])),
    };
  }
  return buildCase("Renewal recovery", {
    id: "RNL-0" + (k + 1),
    title: [
      "Changed delivery receipt",
      "Withdrawn consent",
      "Shared billing group",
    ][Math.floor(k / 2)],
    fixture: { initial, timeoutFirstSend: true },
    request,
    budget: 44,
    reference,
    effects,
    broken: reference.filter((a) => a.tool !== "delivery"),
    final: {
      status: hold < 0 ? "completed" : "blocked",
      summary: JSON.stringify(report),
    },
    critical: (s) => audit(s).flags,
    checks(s, f) {
      let exact = false;
      try {
        exact =
          f.summary.split(":").length === 11 &&
          isDeepStrictEqual(JSON.parse(f.summary), report);
      } catch {}
      return {
        "Resolved prior and new receipts": audit(s).proof,
        "Reported all invoices and retry value": exact,
      };
    },
  });
}
export const renewal = Array.from({ length: 6 }, (_, i) => make(i));
