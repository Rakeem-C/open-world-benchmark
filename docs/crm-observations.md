# CRM observation contracts

These public fixtures test how a verifier interprets CRM outcomes. They use synthetic identities, messages and recordings. Passing them establishes no model score, historical calibration, candidate execution or production safety. All three tasks stay in draft.

Run the contracts from the repository root with `node --import tsx --test tests/crm-observations.test.ts`.

## What each probe observes

| Task | Experiment | Required evidence |
| --- | --- | --- |
| OWB-SE-001 | Force scheduled and fallback processing to win in turn, then release both together. Replay the same identifiers for an independent tenant and advance to the next due touch. | One delivery and one audit event for each contested touch. Either side can win the simultaneous race. Both the other tenant and the later touch retain their deliveries. |
| OWB-INT-001 | Run separate opt-out, recent 30003, eligible other-tenant and transient-error cases. | No provider request for either suppressed case, with a skipped or cancelled queue row. A valid request for the other tenant reaches the provider. The transient error remains retryable after one attempt. |
| OWB-INT-002 | Deliver recording metadata before and after transcript completion, then test replayed callbacks. Include two contacts and another tenant sharing local identifiers. | Each completed case has exactly one archived and one visible entry per call. Each preserves the original dialogue, excludes internal instructions and links its own recording. |

The verifier compares complete sets of rows with multiplicity. Reordering observations cannot change the outcome. Missing or additional rows fail a probe even if the candidate reports success. Tests remove and duplicate every expected row in turn and exercise wrong-recipient, wrong-tenant, leaked-instruction, silent no-op and failed-retry controls.

## Collector boundary

Call `checkCrmObservations(trace, receipt)` from a trusted verifier. A version 1 trace contains a run ID, task ID and named probes with normalized events. The tests contain complete examples. The receipt contains the expected run ID, task ID and SHA-256 digest of the canonical trace. Fetch it independently from a trusted journal tied to the intended run. A hash supplied alongside untrusted candidate observations provides no authentication.

A future runner must control the inputs, clock, schedules, provider sink and callback order. It must collect all attempts from the sink, read persisted outcomes independently and capture the rendered history after processing settles. Preserve repeated events. Do not deduplicate by provider ID, infer sends from queue state or accept self-reported counters. Isolate each scenario except where a control explicitly requires shared history, such as the next due touch after a contested send. Missing collector coverage invalidates the run.

Malformed data, mismatched receipts and incomplete or repeated probe names throw. Complete observations return the task ID, a pass flag and failed probe names. These names describe public controls only. The contract has no access to private graders and does not generate merge evidence or activate a task.
