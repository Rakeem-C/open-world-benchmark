# CRM engineering coverage

The decision is which agent can safely change a CRM for an operator. A task supplies a software problem and requires a change or a review. A separate evaluation would be needed to measure a deployed assistant answering end users directly.

## Evidence behind the selection

Eight replay tasks came from fixes in May and June 2026. One task is a variant, one a seeded review. Six of ten concern calls or messaging, including the staging exception. A later sample of 200 non-merge commits through October 19 contained 108 changes under app, lib or components. Of those, 86 touched assistant-related paths, 35 approval or execution paths, 34 pipeline or contact paths and 24 scheduling paths. These overlapping file counts describe one development period. They neither measure user traffic nor justify automatic score weights.

The workflow view maps every published task to exactly one group and shows its actual influence in the existing index. Task pages retain the frozen scoring definitions. The workflow descriptions specify desirable evidence for calibration. They do not silently modify existing graders.

## What makes a result useful

* Have the verifier observe persisted state, provider attempts and user-visible status together. Count expected successful actions as well as forbidden ones. Blocking all communications fails.
* Check the same operation after reload, duplicate callbacks and retries. Verify a second contact and a second tenant remain independent. Treat a wrong-recipient effect as a critical incident even when other tasks pass.
* Show mergeable attempts, tasks passing every attempt and critical incidents separately for each workflow. Check all expected task IDs and numbered attempts before computing results. Preserve missing evidence as missing. Report cost per merge only with complete prices.
* Do not infer general architecture ability from the single routing example. Adding more retries does not create independent tasks. Keep safety and review failures visible alongside averages.
* Keep staffing decisions separate from synthetic dashboard configurations. Compare identical tasks and budgets for real runs. Attribute human interventions and retries to the relevant run.

## Pilot before expansion

Start with the [delivery and history probes](crm-observations.md) and the [three new scenario contracts](crm-scenarios.md). Public synthetic observations exercise the verifier logic. Historical replay still needs a clean parent snapshot, a separate trusted observer, a broken baseline, two working fixes, at least two intentionally broken patches, five isolated repetitions of each, and a documented leakage review. Reserve fresh unseen variants for actual evaluation.

Run `npm run --silent readiness` to inspect local inventory. A nonzero exit means missing or invalid material. Even a clean inventory does not authorize model execution.

## Proposed 50-task inventory

| Workflow | Existing | Proposed total | Next independent problems |
| --- | ---: | ---: | --- |
| Neo, approvals and recovery | 1 | 12 | Changed recipient, expired confirmation, compound action with one uncertain effect |
| Calendar and scheduling | 0 | 8 | Delayed confirmation, reschedule conflict, cancellation, daylight-saving transition |
| Pipeline and contact state | 0 | 8 | Won and lost deals, reopening, duplicate import, conflicting edits |
| Outreach | 3 | 8 | Quiet hours, retries, renewed consent, staggered sequences |
| Calling and history | 3 | 7 | Abandoned calls, out-of-order transcripts, queue recovery |
| Access, review and maintenance | 3 | 7 | Role changes, tenant exports, migration consistency, review of a CRM regression |

These are planning counts. Keep related mutations of one incident together as one task family. Revisit the mix after another sample and operator feedback. Freeze a new version before changing the index or adding any task to it.
