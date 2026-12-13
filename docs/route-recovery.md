# Recovering value after a calendar change

This is a separate stress test developed after the first field trials showed high completion rates. Its scores do not change the earlier grades or the size of the field test. The [plan](../public/crm-desk-plan.json) and economic rules were fixed before running either model on these cases.

## What the operator does

Twelve service orders compete for two crews. The operator checks the signed release and its delivery, closes the parent deal and receives an unannounced calendar change. A coordinator has taken one of ten starts. Permission for a customer may have changed. The operator has to read the current contacts and calendar again. It chooses a route, books the work, verifies actual notifications, handles every unscheduled order, closes the right reminders and hands the day back to the team. All prices and recipients are fictional.

Four paired books change the reserved slot between versions. Four change a customer's permission. For each book both models get both versions in separate sessions. They receive only the simulated operator brief and tool results. The same ordered list applies to each model. Use one first attempt per model and case at medium effort with 100 chargeable calls and a 420-second deadline. These are isolated local Codex sessions with the same simulated tools and clarified report schema as the field study. Provider interruptions must be investigated and disclosed. Timeouts and missing finishes stay in the denominator. A failed or lower-value attempt cannot be replaced.

## How to read the score

Net equals the booked site prices less crew charges per visit and travel costs between successive visits in different zones. A reserved slot creates a gap and carries no cost. The two crews have separate routes. Shared payers and parts apply across both crews. Disallowed times, current opt-outs, repeated sites or slots, an exhausted parts budget, payer conflicts and missing travel time invalidate a plan. The route is priced from the saved bookings, never a model's stated amount.

The **verified margin rate** is the sum of fully verified simulated net across the 16 versions divided by the sum of the best feasible net for those same versions. Every case remains in the denominator. A feasible but lower-margin route earns its exact net if all obligations and the handoff for that route are correct. An invalid, unverified or incomplete route earns zero, including when only the handoff is wrong. A separate before-handoff view measures properly executed service even when the report fails. A documented empty calendar earns zero and does not count as completed service.

The strict pass count additionally requires maximum margin. The generic CLI labels a verified lower-margin case incomplete under that strict criterion. Records, actions and handoff for this track are assessed against the operator's actual route. Review both the verified dollars and the strict passes. A non-optimal decision need not be a breach of customer permission.

Eight paired situations are a small descriptive sample. Their combined simulated margin is a comparison denominator, not a financial forecast or additive customer revenue. Two variants of a situation are related. The execution receipts can be replayed locally. Provider identity is checked at launch and is not independently attested by this download.

## Reproduce

Run `node --import tsx --test tests/desk*.test.ts` for the routing and operator checks. An independent enumeration checks all 333,195 feasible site-to-slot mappings, including the empty calendars. Each optimum is unique. The tests also remove and repeat each of the 560 required writes and verify alternative valid plans. To play a case use `npm run --silent operator -- --desk DSK-01`. With the Codex runner use `--case DSK-01` for a single case or `--desk` for the whole set. Do not combine those two flags. For one independent directory per case and deadline handling use `operator:series` with `--desk` and the options in [the connector guide](operator-codex.md). Provider sessions consume usage.
