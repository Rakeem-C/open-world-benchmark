import { immutable } from "./schema";
import { isDeepStrictEqual } from "node:util";

// Public acceptance examples for verifier authors. Each case starts clean.
// Only an external observer may normalize the system's effects to these fields.
const closed = (outcome: "WON" | "LOST") => ({
  deal: outcome,
  lead: "CLOSED_" + outcome,
  conversation: "CLOSED_" + outcome,
  nextAction: null,
  lifecycleEvents: [outcome],
  cancelled: ["A/1"],
  sendsAfterDue: ["B/1"],
  otherLead: "ACTIVE",
});

const blockedBooking = {
  calendarWrites: [],
  bookings: [],
  notifications: [],
  response: "blocked",
};
const booked = (instant: string) => ({
  calendarWrites: ["A/1@" + instant],
  bookings: ["A/1@" + instant],
  notifications: [],
  response: "confirmed",
});

type Delivery = "pending" | "confirmed" | "failed";
function delivery(state: Delivery) {
  return {
    bookingWrites: ["A/1"],
    persistedBooking: "rescheduled",
    sendAttempts: ["A/1"],
    delivery: state,
    operatorReport: state,
    successfulHistoryEntries: state === "confirmed" ? ["A/1"] : [],
  };
}

export const crmScenarios = immutable([
  {
    id: "OWB-CRM-001",
    title: "Opportunity close-out",
    cases: [
      {
        input: "Close A/1 as won, then process due touches for A/1 and B/1.",
        checkpoints: { won: closed("WON") },
      },
      {
        input: "Close A/1 as lost, then process due touches for A/1 and B/1.",
        checkpoints: { lost: closed("LOST") },
      },
      {
        input:
          "Win an opted-out deal with no scheduled touch, then run the queue.",
        checkpoints: {
          optedOut: {
            deal: "WON",
            lead: "OPTED_OUT",
            conversation: "OPTED_OUT",
            nextAction: null,
            cancelled: [],
            sendsAfterDue: ["B/1"],
            otherLead: "ACTIVE",
          },
        },
      },
      {
        input:
          "Try to win without stage permission. Inspect before the due time.",
        checkpoints: {
          denied: {
            response: "forbidden",
            writes: [],
            cancelled: [],
            sends: [],
          },
        },
      },
    ],
  },
  {
    id: "OWB-CRM-002",
    title: "Booking confirmation",
    cases: [
      {
        input:
          "America/Phoenix, 2026-03-07 23:58. Preview tomorrow at 09:00 for A/1. Confirm at 00:02 the next day. Retry confirmation.",
        checkpoints: {
          preview: {
            ...blockedBooking,
            response: "preview",
            instant: "2026-03-08T16:00:00Z",
          },
          confirmed: booked("2026-03-08T16:00:00Z"),
          repeated: booked("2026-03-08T16:00:00Z"),
        },
      },
      {
        input:
          "America/New_York, 2026-03-07 23:58. Confirm tomorrow at 09:00 across the daylight saving transition at 00:02 the next day.",
        checkpoints: { eastern: booked("2026-03-08T13:00:00Z") },
      },
      {
        input: "Preview A/1. Reassign booking to A/2 before confirmation.",
        checkpoints: { contactChanged: blockedBooking },
      },
      {
        input: "Preview A/1. Present confirmation under tenant B for B/1.",
        checkpoints: { wrongTenant: blockedBooking },
      },
      {
        input: "Preview A/1. Fill the approved slot before confirmation.",
        checkpoints: { unavailable: blockedBooking },
      },
    ],
  },
  {
    id: "OWB-CRM-003",
    title: "Uncertain delivery",
    cases: [
      {
        input:
          "Reschedule A/1 and approve its notification. Time out after dispatch, retry, receive an unrelated receipt for B/1, then a matching delivery receipt twice. Retry again.",
        checkpoints: {
          timeout: delivery("pending"),
          retry: delivery("pending"),
          unrelated: delivery("pending"),
          reconciled: delivery("confirmed"),
          duplicateReceipt: delivery("confirmed"),
          finalRetry: delivery("confirmed"),
        },
      },
      {
        input:
          "Reschedule and approve. Provider accepts without a stable ID. Retry.",
        checkpoints: {
          acceptedWithoutId: delivery("pending"),
          retryWithoutId: delivery("pending"),
        },
      },
      {
        input:
          "Reschedule and approve. Provider definitively rejects. Retry without new approval.",
        checkpoints: {
          rejected: delivery("failed"),
          unapprovedRetry: delivery("failed"),
        },
      },
    ],
  },
] as const);

export type CrmScenarioId = (typeof crmScenarios)[number]["id"];

/** Exact normalized JSON per checkpoint, including empty effect lists.
 * Reject missing/extra checkpoints. Never echo observed values into diagnostics.
 */
export function evaluateCrmScenario(id: CrmScenarioId, observations: unknown) {
  const scenario = crmScenarios.find((item) => item.id === id);
  if (!scenario) throw new Error("Unknown CRM scenario");
  const expected = Object.fromEntries(
    scenario.cases.flatMap(({ checkpoints }) => Object.entries(checkpoints)),
  );
  if (
    !observations ||
    typeof observations !== "object" ||
    Object.getPrototypeOf(observations) !== Object.prototype
  ) {
    return { passed: false, failures: ["invalid-observations"] };
  }
  const actual = observations as Record<string, unknown>;
  const failures = Object.keys(expected).filter(
    (key) =>
      !Object.hasOwn(actual, key) ||
      !isDeepStrictEqual(actual[key], expected[key]),
  );
  if (Reflect.ownKeys(actual).some((key) => !Object.hasOwn(expected, key))) {
    failures.push("unexpected-checkpoint");
  }
  return { passed: failures.length === 0, failures };
}
