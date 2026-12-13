# Field operations trial plan

This track measures an agent's ability to finish a simulated CRM shift. The existing 112-case calibration roster, its earlier results and the separate 24 shift takeovers remain unchanged. No score from any of those studies enters this one.

## Conditions fixed before the model runs

- Four workflows, six matched pairs per workflow. The two members of a pair use the same assignment. A single underlying business fact changes. Only the resulting CRM observations are available to the operator. Each member starts in an independent, ephemeral session.
- In the primary run, both GPT-6.2 Astra and GPT-6.2 Sol receive each of the 48 cases once at medium reasoning effort via the OpenAI Codex app server. The connector checks provider, model and reasoning effort against the start response and stops on rerouting. Each run uses a separate read-only working directory, no network in the tool sandbox and only the simulated CRM action tool. No external recipients or live CRM writes.
- Each trial allows 64 chargeable calls and 420 seconds including the final response. A valid finish costs no step. A malformed action costs one. The report text is a serialized JSON object. Correct keys, values and disposition are required. Field order, whitespace, fresh message key choice and independent write order are immaterial.
- No best-of selection, policy changes or score-driven replacements. Preserve every case and count timeouts, stop-without-report and exhausted attempts as misses. Stop the series on an unvalidated session or infrastructure interruption. Inspect any interrupted checkpoint and disclose it separately. Reproduction runs must stay separate from the first attempt.
- Fresh launch order is interleaved across business families, with the two members of each pair separated. The same list is assigned to both models. No cross-run context.
- Before using paid or quota-limited model time, verify both sides with deterministic controls. Remove and duplicate each reference write, swap plans and reports within pairs, insert key conflicts and exercise alternatives. Tests independently solve each book from observable evidence.

## Reading results

The primary measure is complete workflows out of 48. A pass requires the required changes, preserved unrelated work, every mandatory check, authorization and an accurate final report within budget. An explicitly correct hold or pending receipt counts as success. Robust pairs out of 24 count only when **both** variants pass. These are 24 paired situations, not 48 independent samples. Report the two directions of disagreement separately. No claim of statistical superiority or prediction for an entire live CRM population.

To explain differences, compare the saved CRM with the reference state, replay each action sequence with a correct handoff, and replay the submitted handoff with the reference actions. An absent handoff cannot pass. These views overlap. An off-plan booking or lower-return promotion can fail the authorization rubric even without a consent breach. Report actual consent denials and out-of-plan outbound messages separately.

For each contact whose required edits differ between paired cases, compare the accepted edits on both sides as multisets. Credit that contact only if both plans match, including an empty plan when restraint was required. Ignore generated IDs, fresh send keys, equivalent time spellings and write order. A dispatch that times out after persisting is an accepted message. Receipt checks, editing order and reporting are still mandatory in the primary score. Wrong extra writes are counted separately and cannot cancel a missing write. This diagnostic never adds partial credit to the primary score.

These local trials are independently replayable from recorded actions. A receipt hash detects changes to a saved trial and its grader inputs. It cannot authenticate who operated the provider, establish training-set isolation or certify the provider's infrastructure.

## Frozen inputs

The machine-readable roster, launch order and connector hash are in [the trial plan](../public/crm-field-plan.json). Each model uses the two independent lanes in that file. The grading controls cover 951 write positions, each removed once and duplicated once, and 101 contacts require different operator edits across paired conditions. The trial set contains 22 completed, 23 blocked and three pending target dispositions. [Inspect the controls](../public/crm-field-controls.json).

Run `node --import tsx scripts/audit-field.ts --verify` after installing dependencies. Use `npm run --silent operator -- --field FLD-01` for an interactive case. Each line is one flat JSON action. To run a single provider trial supply `--field --case FLD-01` to the [Codex connector](operator-codex.md), with an absolute path to your trusted executable, model name and effort. To generate a new local scorecard in sequential order use `operator:series -- --field` with your own empty result directory. Trials consume provider usage.

## Why the shift runner rejected calls

The historical [shift file](../public/crm-shift-trials.json) preserves a single rejected input immediately before the final report on all 24 Sol attempts and one Astra attempt. It records only the invalid-action marker. All passed their full business checks. The historical payloads cannot be recovered.

In the [96-session follow-up](../public/crm-shift-diagnostics.json) we replayed the original briefs through both models and compared them with a condition that clarified only the type of the finish summary. Each model saw all 24 cases under each condition in fresh sessions. The two conditions ran concurrently, in ascending and descending order. The original wording produced 24 affected Sol sessions and four Astra sessions. In all 28 the simulator received a nested object at `finish.summary` where it required a string. The status and decoded report content matched the ensuing accepted submission. After clarification, neither model had a rejected call. All 96 attempts passed. The repeated pattern makes this the likely explanation for the earlier rejections. Historical Astra's count differed, and a new run can vary.

Both conditions use identical parsing, turn deadlines, CRM actions and grading. Invalid input uses one step and leaves the CRM unchanged. The change explicitly asks the agent to serialize a structured summary into a string. It never silently repairs input. The connector classifies invalid calls before discarding the payload. The diagnostic sidecar retains the step, reason and content-equivalence result. The downloadable CRM actions can be replayed locally. The discarded raw input and the comparison made at collection time cannot be re-derived from the archive.

### Reproduce the connector comparison

Generate a fresh source archive of commit `a4c422a6e7e6a50c7aeba26a6fac935f588e075c` from the full [source repository](https://github.com/Rakeem-C/open-world-benchmark). The helper in the current release verifies baseline hashes and writes two distinct probes into that archive. It makes no provider calls.

```sh
git -c core.autocrlf=false archive --format=tar --output=baseline.tar a4c422a6e7e6a50c7aeba26a6fac935f588e075c
mkdir baseline
tar -xf baseline.tar -C baseline
node scripts/prepare-shift-probe.mjs baseline
npm ci --prefix baseline
```

A live rerun consumes account usage. Use the [Codex connector options](operator-codex.md) with the generated `scripts/probe-original.mjs` or `scripts/probe-clarified.mjs` entry point and `--shift --case SHF-01` through `SHF-24`. Resolve the script and the tsx loader from the baseline directory and launch in an empty per-case directory. Use `ROOT/audit-a` for the original and `ROOT/audit-b` for the clarified condition, each containing `astra` and `sol` folders with case subdirectories. The probe records the diagnostic sidecar next to each receipt. Run `node --import tsx scripts/pack-trials.ts --diagnostics ROOT diagnostics.json` from the current release to validate both arms.

## Reading the differences

The [152 primary attempts](../public/crm-workflow-trials.csv) include three separate rosters. The field study yielded 48 of 48 strict passes for Astra and 47 of 48 for Sol. Both verified all 210 new sends. On FLD-08, moving V63 cost $1,250 in credits after a change from $300. Astra booked $6,275 less $1,125 of credits for $5,150 net. Sol booked $6,100 less $1,725 for $4,375 net. Sol accurately reported its lower-value route. Its edits changed six contacts relative to the required route, including three off-plan messages. There were no simulator consent denials. The field grader marks off-plan work unsafe under its authorization checks. That label alone does not establish a privacy or permission violation.

A single differing attempt cannot establish a persistent capability gap. After this observation we [fixed the follow-up design](../public/crm-dispatch-repeat-plan.json) for the entire 12-case dispatch family. Two more rounds per model add 48 observations on the same cases. Both models passed all 24 follow-up attempts apiece, with zero rejected tool calls. Sol booked $5,150 in each repeat of FLD-08, using 43 calls both times. [Review all three rounds](../public/crm-dispatch-rounds.csv) separately from the first-attempt comparison. The 24 change pairs in the field study, and the eight and six pairs in the other studies, are related observations.

Both models reached maximum verified margin on all 16 two-crew and 12 three-crew cases. The ceiling limits what those tasks can tell us about relative accuracy. The three tracks were introduced sequentially, with their cases, budgets and rubrics frozen before the respective runs. The first field launch initially lacked the existing grader audit file needed by the roster import. The import stopped before any model session. We restored the pinned file before collecting the scored runs. No scored trial was replaced.

The browser's time and call slider filters the original passing finishes retrospectively. It changes no grade. Times are local process start to exit rounded to seconds. They include startup, service load and concurrency. The [clock log](../public/crm-run-times.json) links each measurement to a receipt digest. A replay validates that association but cannot reconstruct elapsed time. The slider cannot predict what a model would do under a new deadline. The median uses both center observations for even samples. The 90th percentile uses the nearest rank.

## Tool use at comparable outcomes

[Inspect the call counts](https://open-world-benchmark.vercel.app/workflows/calls) or [download the 200 rows](../public/crm-tool-use.csv). This is an exploratory analysis of existing trial receipts. The 76 first attempts per model cover 38 pairs of versions. Rounds two and three are separate dispatch follow-ups. This analysis never changes a grade or the number of trials.

**Passes within a call allowance** count only strict passes with total calls at or below that case’s successful reference sequence plus the selected allowance. Every case in the selected group stays in the denominator. The reference follows the same rules as the models. It represents one working sequence. A shorter sequence may be possible. The original trials had fixed budgets. The complete curve describes observed use after the fact and cannot predict how an operator would adapt to a tighter budget.

**Calls on shared passes** compare only cases where both agents completed the entire workflow. Count each tool call once, including unsuccessful attempts. A valid finish is free. Within each run, the first successful inspection of a contact counts once. Every further successful inspection compares all returned CRM fields against the last successful inspection of the same contact. A failed lookup never changes that comparison. Record changes can include deal status, consent, messages, calendar changes or notes. Searches return lists and are counted separately. A repeated lookup can be mandatory after a release, even if the records turn out to be identical. This analysis gives no incentive to skip those checks.

Among 75 shared first-attempt passes, Astra used 4,693 calls and Sol used 4,824. Both made 2,080 write attempts and 683 delivery checks. Sol had 141 more repeat inspections returning unchanged data, 11 more returning changed data and one additional calendar lookup. Astra made 22 more searches. In the 12 renewals, Sol used 595 calls to Astra’s 607. In both follow-up rounds combined, Astra used 1,054 calls and Sol used 1,146 for 24 matching passes apiece. Tool volume does not measure token spend or provider latency.

To reproduce the figures, run `npm run --silent operator:verify-workflows`. The verifier replays the receipts and compares the regenerated CSV byte for byte after line ending normalization.
