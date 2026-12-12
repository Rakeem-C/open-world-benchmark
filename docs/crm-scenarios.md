# CRM acceptance examples

These three public contracts describe behavior that an engineering fix must preserve. They use fabricated identities and fixed clocks. The ten draft tasks and their Engineering Index remain unchanged. No model or production CRM has run these cases.

Run the examples from the repository root with `node --import tsx --test tests/crm-scenarios.test.ts`.

| Contract | Business decision | Failure caught |
| --- | --- | --- |
| OWB-CRM-001 | Can we close a deal without continuing outreach or reactivating an opted-out lead? | Marking the deal won while leaving the lead open, or stopping every tenant's queue |
| OWB-CRM-002 | Does confirmation book the exact slot the operator previewed? | Reinterpreting “tomorrow” after midnight, using a fixed UTC offset, or writing after the contact changes |
| OWB-CRM-003 | Can the operator trust the status after a provider timeout? | Reporting premature success, sending twice, or reversing a durable booking after notification failure |

## Running a verifier against the contract

Import `crmScenarios` and `evaluateCrmScenario` from `src/core/crm-scenarios.ts`. Run each case from a fresh fixture. Use case order for execution and checkpoint names for joins. A trusted observer must gather the entire normalized checkpoint map before calling `evaluateCrmScenario(id, observations)`. The result contains a boolean `passed` and the list of failed checkpoint names. Every checkpoint must match, including all arrays and empty lists. Extra or absent evidence fails.

- A/1 and B/1 are lead 1 in separate tenants. A/2 is a different lead in tenant A. Seed the unrelated B/1 touch as due along with the target where applicable. Record durable contact and conversation states, cancellation targets, lifecycle events and actual sends after the due queue drains.
- For bookings, use a frozen request clock and a separate confirmation clock. The request at 23:58 on March 7, 2026 approves 09:00 on March 8. That is 16:00 UTC in Phoenix and 13:00 UTC in New York. Observe successful calendar writes and persisted slots in UTC with second precision, formatted as tenant/contact@instant. Exclude fixture setup changes from writes. A preview has no effects and these cases authorize no notification.
- For delivery, start with a confirmed reschedule and one separately approved notification. Observe actual send attempts at the provider boundary, durable booking changes, operator-visible status, and success history. Lists accumulate across checkpoints in the same case. Pending means delivery is unproven, confirmed requires correlated authoritative evidence, and failed means definitive rejection. A duplicate receipt must leave exactly one success entry. No new approval is given after rejection.

The tests include independent passing examples and deliberately broken traces. A candidate that can submit its own observations could copy the expected map. Before activation, use an isolated adapter with externally captured effects, private fixture variants, and baseline, alternative-fix, mutation, repeatability and leakage checks. These examples alone certify neither a runner nor a task.
