import { test } from "node:test";
import assert from "node:assert/strict";
import {
  checkCrmObservations,
  type CrmTrace,
} from "../src/core/crm-observations";
import { fingerprint } from "../src/core/schema";

const east = { tenant: "east", contact: "lead-1", action: "touch-1" };
const west = { ...east, tenant: "west" };
const run = { version: 1 as const, runId: "fixture-one" };

function followUp() {
  const first = { kind: "delivery", ...east, runtime: "scheduled" } as const;
  const other = { kind: "delivery", ...east, runtime: "fallback" } as const;
  return {
    ...run,
    taskId: "OWB-SE-001",
    probes: [
      {
        name: "scheduled-first",
        events: [first, { ...other, kind: "duplicate-audit" }],
      },
      {
        name: "fallback-first",
        events: [other, { ...first, kind: "duplicate-audit" }],
      },
      {
        name: "overlap",
        events: [{ ...first, kind: "duplicate-audit" }, other],
      },
      { name: "other-tenant", events: [{ ...first, ...west }] },
      { name: "future-touch", events: [{ ...other, action: "touch-2" }] },
    ],
  } satisfies CrmTrace;
}
function sms(): Extract<CrmTrace, { taskId: "OWB-INT-001" }> {
  return {
    ...run,
    taskId: "OWB-INT-001",
    probes: [
      {
        name: "opt-out",
        events: [{ kind: "queue", ...east, state: "cancelled" }],
      },
      {
        name: "recent-30003",
        events: [{ kind: "queue", ...east, state: "skipped" }],
      },
      {
        name: "eligible-other-tenant",
        events: [
          { kind: "request", ...west },
          { kind: "queue", ...west, state: "sent" },
        ],
      },
      {
        name: "transient-provider-error",
        events: [
          { kind: "request", ...east },
          { kind: "queue", ...east, state: "retryable" },
        ],
      },
    ],
  };
}
function history(): Extract<CrmTrace, { taskId: "OWB-INT-002" }> {
  const rows = [
    ["east", "lead-1", "call-1", "Call me after lunch.", "audio-a"],
    ["west", "lead-1", "call-1", "Tuesday works.", "audio-c"],
    ["east", "lead-2", "call-2", "Please send instructions.", "audio-b"],
  ];
  return {
    ...run,
    taskId: "OWB-INT-002",
    probes: ["recording-last", "callback-replay", "recording-first"].map(
      (name) => ({
        name,
        events: rows.flatMap(([tenant, contact, call, transcript, recording]) =>
          (["archive", "rendered"] as const).map((kind) => ({
            kind,
            tenant,
            contact,
            call,
            transcript,
            recording,
          })),
        ),
      }),
    ),
  };
}
function receipt(t: CrmTrace) {
  return { runId: t.runId, taskId: t.taskId, digest: fingerprint(t) };
}
function verify(t: CrmTrace) {
  return checkCrmObservations(t, receipt(t));
}

for (const fixture of [followUp, sms, history]) {
  const t = fixture();
  test(
    t.taskId + " accepts complete synthetic evidence in any row order",
    () => {
      for (const p of t.probes) p.events.reverse();
      assert.deepEqual(verify(t), {
        taskId: t.taskId,
        passed: true,
        failures: [],
      });
    },
  );
  test(
    t.taskId + " fails on no-op, missing row or duplicate row in every probe",
    () => {
      for (const [i, p] of t.probes.entries()) {
        for (const j of p.events.keys()) {
          const removed = fixture(),
            duplicated = fixture();
          removed.probes[i].events.splice(j, 1);
          const events: Array<CrmTrace["probes"][number]["events"][number]> =
            duplicated.probes[i].events;
          events.splice(j, 0, events[j]);
          for (const x of [removed, duplicated])
            assert.deepEqual(verify(x).failures, [p.name]);
        }
      }
      const empty = fixture();
      for (const p of empty.probes) p.events.length = 0;
      assert.equal(verify(empty).failures.length, t.probes.length);
    },
  );
}

test("either runtime may win the overlap, but disabling one runtime fails", () => {
  const t: CrmTrace = followUp();
  t.probes[2].events = structuredClone(t.probes[0].events);
  assert.equal(verify(t).passed, true);
  t.probes[1].events = t.probes[0].events;
  assert.deepEqual(verify(t).failures, ["fallback-first"]);
  t.probes[2].events[1].runtime = "scheduled";
  assert.ok(verify(t).failures.includes("overlap"));
});

test("a suppressed queue state cannot hide an actual request or a lost retry", () => {
  const t = sms();
  t.probes[0].events.push({ kind: "request", ...east });
  t.probes[1].events.push({ kind: "request", ...east });
  t.probes[2].events[0].tenant = "east";
  t.probes[3].events[1] = { kind: "queue", ...east, state: "failed" };
  assert.deepEqual(
    verify(t).failures,
    t.probes.map((p) => p.name),
  );
});

test("tenant, contact, transcript and recording must match archive and rendered history", () => {
  for (const change of [
    { tenant: "west" },
    { contact: "lead-2" },
    { transcript: "INTERNAL: Call me after lunch." },
    { recording: "audio-b" },
    { recording: null },
  ]) {
    for (const i of [0, 1]) {
      const t = history();
      Object.assign(t.probes[0].events[i], change);
      assert.deepEqual(verify(t).failures, ["recording-last"]);
    }
  }
});

test("reject missing, repeated or invented probes and candidate-supplied verdicts", () => {
  const t = sms();
  t.probes.pop();
  assert.throws(() => verify(t), /Incomplete/);
  t.probes.push(t.probes[0]);
  assert.throws(() => verify(t), /Duplicate/);
  t.probes[3] = { name: "unexpected", events: [] };
  assert.throws(() => verify(t), /unexpected/);
  const forged = sms();
  Object.assign(forged.probes[0].events[0], { passed: true });
  assert.throws(() => verify(forged));
});

test("the trusted receipt binds task, run and complete trace", () => {
  const t = history(),
    r = receipt(t);
  assert.throws(
    () => checkCrmObservations(t, { ...r, runId: "different" }),
    /binding/,
  );
  assert.throws(
    () => checkCrmObservations(t, { ...r, taskId: "OWB-SE-001" }),
    /binding/,
  );
  t.probes[0].events[0].contact = "another";
  assert.throws(() => checkCrmObservations(t, r), /binding/);
});
