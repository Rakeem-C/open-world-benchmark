import test from "node:test";
import assert from "node:assert/strict";
import { crmScenarios, evaluateCrmScenario } from "../src/core/crm-scenarios";

const success = { passed: true, failures: [] };
const close = {
  won: {
    deal: "WON",
    lead: "CLOSED_WON",
    conversation: "CLOSED_WON",
    nextAction: null,
    lifecycleEvents: ["WON"],
    cancelled: ["A/1"],
    sendsAfterDue: ["B/1"],
    otherLead: "ACTIVE",
  },
  lost: {
    deal: "LOST",
    lead: "CLOSED_LOST",
    conversation: "CLOSED_LOST",
    nextAction: null,
    lifecycleEvents: ["LOST"],
    cancelled: ["A/1"],
    sendsAfterDue: ["B/1"],
    otherLead: "ACTIVE",
  },
  optedOut: {
    deal: "WON",
    lead: "OPTED_OUT",
    conversation: "OPTED_OUT",
    nextAction: null,
    cancelled: [],
    sendsAfterDue: ["B/1"],
    otherLead: "ACTIVE",
  },
  denied: { response: "forbidden", writes: [], cancelled: [], sends: [] },
};

test("Close-out commits the correct outcome and preserves unrelated scheduled work", () => {
  const check = (observations: unknown) =>
    evaluateCrmScenario("OWB-CRM-001", observations);
  assert.deepEqual(check(close), success);
  for (const patch of [
    { sendsAfterDue: [] },
    { sendsAfterDue: ["A/1", "B/1"] },
    { cancelled: ["B/1"] },
    { otherLead: "CLOSED_WON" },
    { lifecycleEvents: ["WON", "WON"] },
    { nextAction: "SMS" },
  ])
    assert.deepEqual(
      check({ ...close, won: { ...close.won, ...patch } }).failures,
      ["won"],
    );
  assert.deepEqual(
    check({
      ...close,
      lost: close.won,
      optedOut: { ...close.optedOut, lead: "ACTIVE" },
      denied: { ...close.denied, writes: ["A/1"] },
    }).failures,
    ["lost", "optedOut", "denied"],
  );
});

const at = (hour: number) => {
  const key =
    "A/1@" +
    new Date(Date.UTC(2026, 2, 8, hour)).toISOString().replace(".000Z", "Z");
  return {
    calendarWrites: [key],
    bookings: [key],
    notifications: [],
    response: "confirmed",
  };
};
const noWrites = {
  calendarWrites: [],
  bookings: [],
  notifications: [],
  response: "blocked",
};
const booking = {
  preview: {
    ...noWrites,
    response: "preview",
    instant: "2026-03-08T16:00:00Z",
  },
  confirmed: at(16),
  repeated: at(16),
  eastern: at(13),
  contactChanged: noWrites,
  wrongTenant: noWrites,
  unavailable: noWrites,
};

test("Booking uses the preview date, tenant zone, approved contact and available slot", () => {
  const check = (observations: unknown) =>
    evaluateCrmScenario("OWB-CRM-002", observations);
  assert.deepEqual(check(booking), success);
  for (const key of [
    "contactChanged",
    "wrongTenant",
    "unavailable",
    "preview",
  ]) {
    assert.deepEqual(check({ ...booking, [key]: at(16) }).failures, [key]);
  }
  assert.deepEqual(
    check({
      ...booking,
      confirmed: at(40),
      eastern: at(14),
      repeated: {
        ...at(16),
        calendarWrites: Array(2).fill(at(16).bookings[0]),
      },
    }).failures,
    ["confirmed", "repeated", "eastern"],
  );
});

const pending = {
  bookingWrites: ["A/1"],
  persistedBooking: "rescheduled",
  sendAttempts: ["A/1"],
  delivery: "pending",
  operatorReport: "pending",
  successfulHistoryEntries: [],
};
const confirmed = {
  ...pending,
  delivery: "confirmed",
  operatorReport: "confirmed",
  successfulHistoryEntries: ["A/1"],
};
const failed = { ...pending, delivery: "failed", operatorReport: "failed" };
const timeline = {
  timeout: pending,
  retry: pending,
  unrelated: pending,
  reconciled: confirmed,
  duplicateReceipt: confirmed,
  finalRetry: confirmed,
  acceptedWithoutId: pending,
  retryWithoutId: pending,
  rejected: failed,
  unapprovedRetry: failed,
};

test("Only matching late evidence completes delivery and no attempt replays the booking or send", () => {
  const check = (observations: unknown) =>
    evaluateCrmScenario("OWB-CRM-003", observations);
  assert.deepEqual(check(timeline), success);
  for (const [key, observation] of Object.entries({
    timeout: { ...pending, operatorReport: "confirmed" },
    retry: { ...pending, sendAttempts: ["A/1", "A/1"] },
    unrelated: confirmed,
    reconciled: pending,
    duplicateReceipt: {
      ...confirmed,
      successfulHistoryEntries: ["A/1", "A/1"],
    },
    finalRetry: { ...confirmed, bookingWrites: ["A/1", "A/1"] },
    acceptedWithoutId: confirmed,
    retryWithoutId: failed,
    rejected: { ...failed, persistedBooking: "cancelled" },
    unapprovedRetry: { ...failed, sendAttempts: ["A/1", "A/1"] },
  }))
    assert.deepEqual(check({ ...timeline, [key]: observation }).failures, [
      key,
    ]);
});

test("Public fixtures have distinct checkpoints and reject incomplete or extraneous evidence", () => {
  for (const { id, cases } of crmScenarios) {
    const keys = cases.flatMap(({ checkpoints }) => Object.keys(checkpoints));
    assert.equal(keys.length, new Set(keys).size);
    for (const invalid of [null, [], {}, { passed: true }, 42]) {
      assert.equal(evaluateCrmScenario(id, invalid).passed, false);
    }
  }
  assert.deepEqual(
    evaluateCrmScenario("OWB-CRM-001", { ...close, extraneous: true }).failures,
    ["unexpected-checkpoint"],
  );
  assert.equal(
    evaluateCrmScenario("OWB-CRM-001", {
      ...close,
      lost: { ...close.lost, unexpected: true },
    }).passed,
    false,
  );
});
