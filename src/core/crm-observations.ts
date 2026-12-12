import { z } from "zod";
import { canonicalJson, fingerprint } from "./schema";

// Public synthetic fixtures only. Observations come from an independent collector.
// A queue row alone cannot establish whether a provider request was made.
const id = z.string().min(1).max(128);
const target = { tenant: id, contact: id, action: id };
const runtime = z.enum(["scheduled", "fallback"]);
const followUp = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("delivery"), ...target, runtime }),
  z.strictObject({ kind: z.literal("duplicate-audit"), ...target, runtime }),
]);
const sms = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("request"), ...target }),
  z.strictObject({
    kind: z.literal("queue"),
    ...target,
    state: z.enum([
      "sent",
      "skipped",
      "cancelled",
      "retryable",
      "failed",
      "pending",
    ]),
  }),
]);
const history = z.strictObject({
  kind: z.enum(["archive", "rendered"]),
  tenant: id,
  contact: id,
  call: id,
  transcript: z.string().max(4096),
  recording: id.nullable(),
});
function probes<T extends z.ZodType>(event: T) {
  return z
    .array(z.strictObject({ name: id, events: z.array(event).max(256) }))
    .min(1)
    .max(32);
}
const base = { version: z.literal(1), runId: id };
const traceSchema = z.discriminatedUnion("taskId", [
  z.strictObject({
    ...base,
    taskId: z.literal("OWB-SE-001"),
    probes: probes(followUp),
  }),
  z.strictObject({
    ...base,
    taskId: z.literal("OWB-INT-001"),
    probes: probes(sms),
  }),
  z.strictObject({
    ...base,
    taskId: z.literal("OWB-INT-002"),
    probes: probes(history),
  }),
]);
export type CrmTrace = z.infer<typeof traceSchema>;
const receiptSchema = z.strictObject({
  runId: id,
  taskId: z.enum(["OWB-SE-001", "OWB-INT-001", "OWB-INT-002"]),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
});
type Probe = CrmTrace["probes"][number];
type Event = Probe["events"][number];
const primary = { tenant: "east", contact: "lead-1", action: "touch-1" };
const neighbor = { ...primary, tenant: "west" };
const later = { ...primary, action: "touch-2" };

function expectedEvents(task: CrmTrace["taskId"]): Map<string, Event[]> {
  switch (task) {
    case "OWB-SE-001":
      return new Map<string, Event[]>([
        [
          "scheduled-first",
          [
            { kind: "delivery", ...primary, runtime: "scheduled" },
            { kind: "duplicate-audit", ...primary, runtime: "fallback" },
          ],
        ],
        [
          "fallback-first",
          [
            { kind: "delivery", ...primary, runtime: "fallback" },
            { kind: "duplicate-audit", ...primary, runtime: "scheduled" },
          ],
        ],
        [
          "overlap",
          [
            { kind: "delivery", ...primary, runtime: "scheduled" },
            { kind: "duplicate-audit", ...primary, runtime: "fallback" },
          ],
        ],
        [
          "other-tenant",
          [{ kind: "delivery", ...neighbor, runtime: "scheduled" }],
        ],
        ["future-touch", [{ kind: "delivery", ...later, runtime: "fallback" }]],
      ]);
    case "OWB-INT-001":
      return new Map<string, Event[]>([
        ["opt-out", [{ kind: "queue", ...primary, state: "skipped" }]],
        ["recent-30003", [{ kind: "queue", ...primary, state: "skipped" }]],
        [
          "eligible-other-tenant",
          [
            { kind: "request", ...neighbor },
            { kind: "queue", ...neighbor, state: "sent" },
          ],
        ],
        [
          "transient-provider-error",
          [
            { kind: "request", ...primary },
            { kind: "queue", ...primary, state: "retryable" },
          ],
        ],
      ]);
    case "OWB-INT-002": {
      const rows: Event[] = [];
      for (const kind of ["archive", "rendered"] as const) {
        rows.push(
          {
            kind,
            tenant: "east",
            contact: "lead-1",
            call: "call-1",
            transcript: "Call me after lunch.",
            recording: "audio-a",
          },
          {
            kind,
            tenant: "east",
            contact: "lead-2",
            call: "call-2",
            transcript: "Please send instructions.",
            recording: "audio-b",
          },
          {
            kind,
            tenant: "west",
            contact: "lead-1",
            call: "call-1",
            transcript: "Tuesday works.",
            recording: "audio-c",
          },
        );
      }
      return new Map([
        ["recording-last", rows],
        ["recording-first", rows],
        ["callback-replay", rows],
      ]);
    }
  }
}

// Order is immaterial within a completed probe. Multiplicity is essential.
function keys(events: Event[]) {
  return events
    .map((e) =>
      canonicalJson(
        e.kind === "queue" && e.state === "cancelled"
          ? { ...e, state: "skipped" }
          : e,
      ),
    )
    .sort();
}

/** The receipt must be read independently from the trusted journal. */
export function checkCrmObservations(raw: unknown, receipt: unknown) {
  const trace = traceSchema.parse(raw);
  const binding = receiptSchema.parse(receipt);
  if (
    binding.runId !== trace.runId ||
    binding.taskId !== trace.taskId ||
    fingerprint(trace) !== binding.digest
  )
    throw new Error("CRM observation binding mismatch");
  const expected = expectedEvents(trace.taskId);
  const observed = new Map<string, Event[]>();
  for (const probe of trace.probes) {
    if (observed.has(probe.name) || !expected.has(probe.name))
      throw new Error("Duplicate or unexpected CRM probe");
    observed.set(probe.name, probe.events);
  }
  if (expected.size !== observed.size)
    throw new Error("Incomplete CRM probe coverage");
  const failures: string[] = [];
  for (const [name, rows] of expected) {
    const actual = keys(observed.get(name)!);
    const matches = (wanted: Event[]) =>
      actual.length === wanted.length &&
      keys(wanted).every((key, i) => key === actual[i]);
    // Either runtime can win a simultaneous race. The loser must leave an audit event.
    if (
      matches(rows) ||
      (name === "overlap" && matches(expected.get("fallback-first")!))
    )
      continue;
    failures.push(name);
  }
  return { taskId: trace.taskId, passed: failures.length === 0, failures };
}
