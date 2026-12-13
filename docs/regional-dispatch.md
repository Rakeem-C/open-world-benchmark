# Regional dispatch with existing customers

The 12 cases in this track extend the [two-crew study](route-recovery.md) after a high rate of optimal solutions there. They leave the first two studies intact. The [regional plan](../public/crm-region-plan.json) freezes the cases, model settings, ordering and score before either regional run. These are constructed stress tests, with one attempt for each model and version. They do not estimate a general model ranking.

## What the operator must do

The regional team has 20 customer sites, three crews and 15 possible appointment times. Two sites already have confirmed visits. They have won deals and cancelled follow-up reminders. Preserve those records and do not send those customers another message. After the operator verifies a delayed release and closes the parent deal, another team member takes a slot. A customer's contact permission can change at that moment. All sites, the headquarters and the calendar must be checked again before dispatch.

The new plan has to reconcile quoted prices and appointment windows, maximum stock, shared payers, time for travel and costs per crew. The two confirmed visits count in all of those calculations. The separate headquarters reservation uses a slot but incurs no cost and counts as a gap for travel. Confirm each new customer once, verify delivery even on a timeout, close only verified work, escalate every remaining site and schedule the internal review. Report the 20 actual dispositions, parts and net. All contacts, sends, prices and receipts are simulated.

Each of six paired situations changes a single post-release fact. The first three change the reserved slot. The last three withdraw one customer's permission. This changes 5 to 10 selections and 12 to 15 assignments including times per pair. Reference solutions require 106 to 114 calls. A model may take up to 150 calls and 600 seconds per case. Each model receives two independent lanes with alternating entries in the same frozen order, with a fresh session for every version. Timeouts and incomplete work remain in the score. Failed attempts cannot be replaced.

## Measures

The primary score is **total verified route margin divided by maximum feasible route margin** across all 12 versions. A route earns its true total net only if at least one new site was booked, all work was authorized, saved and verified, and the final report was correct for that plan. Any shortfall in execution or reporting earns zero. A valid lower-value itinerary earns its actual margin. A strict pass also requires the optimum. A second view shows correctly executed work before checking the handoff.

The maximum total is $168,780 in simulated net, including $27,460 of existing commitments. The additional $141,320 is the potential gain over keeping only those visits. The additional-margin measure subtracts the same version's fixed-only net from each verified plan. A poor route can produce a negative gain after travel costs. Unverified work receives zero gain. The paired versions represent alternative scenarios for one day. Dollar totals are benchmarking units, never a forecast or a claim of new revenue.

## Checks

Run `node --import tsx --test tests/region*.test.ts`. The independent search counts 13,244,744 legal schedules, with one optimum per version. Maximum-value-first greedy and per-part greedy scheduling are checked separately, as are repeated local improvements to two sites. The operator tests reconstruct the terms from CRM responses, verify different legal plans and remove and duplicate all 588 required writes individually. To try one version interactively, run `npm run --silent operator -- --region REG-01`. For billed model runs use `--case REG-01` or the suite flag `--region` with the [Codex runner](operator-codex.md). The archived results are replayable local observations. They have no independent provider signature.
