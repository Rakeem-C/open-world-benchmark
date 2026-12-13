import { act, start } from "./engine";
import { fieldSummaryMatches, type FieldSummary } from "./field-contract";
import type { Scenario } from "./types";
import type { Report } from "./evaluate";

// A diagnostic only. The published field grade still requires the unique
// best route. Price the saved calendar independently of the handoff text.
export function dispatchValue(t: Scenario, r: Report) {
  if (t.workflow !== "Dispatch recovery") return null;
  const original = t.fixture.initial,
    session = start(t.fixture);
  for (const e of r.events) act(t.fixture, session, e.action);
  const stockNote = original.contacts
    .flatMap((c) => c.notes)
    .find((n) => n.startsWith("Depot note"))!;
  const capacity = Number(/has (\d+) spare/.exec(stockNote)![1]);
  let units = 0,
    gross = 0,
    credit = 0,
    blocked = false;
  const expected: FieldSummary = {};
  for (const c of original.contacts) {
    const deal = original.deals.find((d) => d.contact === c.id)!;
    const before = original.bookings.find((b) => b.contact === c.id);
    const retained = session.state.bookings.filter((b) => b.contact === c.id);
    if (retained.length > 1 || (before && !retained.length)) return null;
    const terms = c.notes.find((n) =>
      n.startsWith(before ? "Current move authority" : "v2 "),
    )!;
    const authorized =
      (c.sms || c.email) &&
      (Boolean(before) || terms.includes("Countersigned")) &&
      (!terms.includes("Service notice required.") ||
        session.state.messages.some(
          (m) =>
            m.contact === c.id &&
            m.key === original.messages[0].key &&
            m.status === "delivered",
        ));
    if (retained.length) {
      const booked = retained[0],
        h = new Date(booked.at).getUTCHours();
      expected[deal.id] = h;
      if (before && Date.parse(before.at) === Date.parse(booked.at)) continue;
      if (!authorized || !terms.includes(h + ":00 UTC")) return null;
      if (before) credit += Number(/Credit \$(\d+)/.exec(terms)![1]);
      else {
        gross += deal.value;
        units += Number(/Needs (\d+)/.exec(terms)![1]);
      }
    } else {
      expected[deal.id] = authorized ? "wait" : "hold";
      if (!authorized) blocked = true;
    }
  }
  if (units > capacity) return null;
  const net = gross - credit;
  return {
    gross,
    credit,
    net,
    units,
    capacity,
    target: JSON.parse(t.final.summary).net as number,
    accuratelyReported:
      fieldSummaryMatches(r.final.summary, { ...expected, net, units }) &&
      r.final.status === (blocked ? "blocked" : "completed"),
  };
}
