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
