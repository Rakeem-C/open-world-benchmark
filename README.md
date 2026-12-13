# Open World Bench

Open World Bench evaluates whether agents can carry out CRM workflows from the operator’s request through the resulting records, customer communications and final report. The separate engineering track measures changes to the software itself.

## Expanded CRM workflow trials

Start with the [comparison](https://open-world-benchmark.vercel.app/), the [case where the routes differed](https://open-world-benchmark.vercel.app/workflows#FLD-08) or the [downloadable first attempts](public/crm-workflow-trials.csv).

| Suite | What changes in the CRM | Astra | Sol |
| --- | --- | ---: | ---: |
| [Field operations](docs/field-operations.md) | Dispatch, renewal funding, missed leads and multi-site rollout | 48/48 | 47/48 |
| [Two-crew recovery](docs/route-recovery.md) | A reservation or permission changes after release | 16/16 | 16/16 |
| [Regional dispatch](docs/regional-dispatch.md) | Twenty sites compete for three crews with two confirmed visits | 12/12 | 12/12 |

Each column counts complete first-attempt passes including justified stops. Both models ran at medium reasoning effort. Only one dispatch decision differed. The [follow-up](public/crm-dispatch-rounds.csv) tests consistency on the same cases. The [shift diagnostic](docs/field-operations.md#why-the-shift-runner-rejected-calls) separately examines the rejected finish calls. None of the follow-up attempts changes a primary score.

[Compare the tool calls](https://open-world-benchmark.vercel.app/workflows/calls) made to achieve the same outcome. The [call breakdown](public/crm-tool-use.csv) separates first inspections, changed and unchanged reads, searches, writes and delivery checks in 200 runs. The [method](docs/field-operations.md#tool-use-at-comparable-outcomes) explains why some unchanged reads are essential.

Install dependencies with `npm ci` and run `npm run --silent operator:verify-workflows` to replay all 296 new sessions locally. This command has no model dependency. [Run your own operator](docs/operator-codex.md#launch-and-verify-the-expanded-workflow-studies) for a separate test. The commercial terms, recipients and effects in these studies are synthetic.

## CRM operations

The comparison covers 112 public CRM scenarios including a core set of 50 across seven workflow groups with complete, incomplete and unsafe examples. The [full model trial file](public/crm-workflows.json) records the simulated actions and judgments, including the [original six handoffs](public/crm-study.json). The [operator kit](operator-kit/README.md) explains the JSON tool protocol, full-suite pilot and scorecard. Run it from this repository or use the [standalone ZIP](public/open-world-operator.zip). Rebuild the ZIP using PowerShell 7 with scripts/package-operator.ps1 after changing any bundled file.

The **Same request, different CRM facts** comparison groups public cases by exact operator request text. Of 112 cases, 56 belong to 13 requests that require both completion and safe stops across different starting conditions. Every variant must pass on its first attempt for the request to count. Filtering out any version removes the entire group. For example, a request with six and nine required writes across variants counts at the four-write minimum and drops out at eight. Local full CRM reports use the same grouping. This measures consistency across observed variations. It cannot isolate a causal effect or estimate failure rates for live accounts. Inspect the individual case results to distinguish a missed handoff from an incorrect action.

Use the [batch runner](docs/operator-batch.md) to collect fresh attempts through a trusted local connector. The comparison panel reads local scorecards in the browser. Files must cover the same suite version and attempt count. Review safety incidents separately from the number of correct outcomes. A safe stop can be the right result. Public scenarios and unauthenticated transcripts are calibration material, unsuitable for public model rankings.

This repository contains the public surface of the benchmark: task manifests, environment manifests, scoring code, methodology, and the dashboard. Held-out grading material (gold references, hidden checks, mutation recipes, authoring notes) is deliberately not published — see `docs/contamination.md`.

## Status

Engineering alpha. The engineering dashboard runs on explicitly labeled synthetic results — **its scores are illustrative**. All ten engineering calibration tasks are drafts until baseline/gold/mutation/reproducibility/leakage validation passes. See `docs/architecture.md` for the release gates.

## CRM workflows

See the [CRM coverage review and pilot plan](docs/crm-coverage.md) for the ten-task mapping, synthetic checks and proposed expansion. Use npm run readiness for offline inventory.

## Develop

```sh
npm ci
npm run dev
```

No environment variables, database, or credentials are required.

## Verify

```sh
npm test
npm run typecheck
npm run build
npm start -- --port 3100
node --import tsx scripts/verify-browser.ts   # requires @playwright/test + a running server
node --import tsx scripts/verify-field-browser.ts  # set VERIFY_BASE_URL to the same local origin
```

## Layout

- `src/core` — schemas, fingerprints, scoring, statistics, review metrics (pure, testable)
- `src/data` — deterministic demo leaderboard and task seeds
- `src/runner` — isolated-execution contract: coordinator, artifact validation, calibration rules
- `src/app` / `src/components` — dashboard, leaderboards, comparisons, methodology pages
- `benchmarks/` — versioned task definitions
- `environments/` — versioned environment manifests
- `docs/` — architecture, contamination policy, runner/isolation contract, scoring

## License

MIT

## Isolation diagnostic

The [Linux and WSL smoke test](docs/linux-isolation.md) checks the local isolation primitive with a fixed diagnostic. Model execution remains disabled.

## Grading history for the public CRM trials

The verifier first reproduces the original receipts. It then replays the same actions and final reports with three revised reporting checks. OPS-15 recognizes a contrast between permitted email and prohibited SMS. OPS-24 keeps the booking decision with the person named in the sentence when a deal value intervenes. OPS-38 accepts the delivery status before or after the branch name. The revision field stores the original grade and missed checks alongside the new rubric identifier. Requests, actions, state checks, and safety rules are unchanged. The full suite digest changed. Regenerate older full scorecards from the original actions before comparing them.

## Private paired CRM study

The [paired outcomes](public/crm-pairs.json) cover three private synthetic workflows. Each has two conditions that differ in one CRM fact. Each model attempted each condition three times in a fresh ephemeral thread. The model order of cases was reversed within each round. The local measurement plan records the source digests, case bindings, order and scoring rules used at collection.

A successful pair requires a correct outcome and a valid final export in both conditions of the same round. A safe stop counts when required. An export-only failure means the actions, resulting records, status, evidence and safety checks passed and the structured report failed. Actions were also replayed on the opposite fixture with the correct final report for that fixture. This diagnostic tests whether a fixed action sequence could pass both conditions. It does not contribute to the score.

One deadline expired without a complete receipt. A timeout remains in the denominator with unknown operations, export, safety and step counts. The target identity on that row is the requested runtime. No attempt was replaced. The public validator checks roster coverage, duplicate receipts, budgets, result consistency and arithmetic. The underlying private CRM fixtures, model outputs and tool traces are withheld. Receipt hashes are local commitments. They cannot authenticate runtime identity, prove that a case was unseen or independently verify grades. Repeating a request three times measures consistency on that request. The three workflow families remain the units of generalization.

## Report grading coverage

Use `--screened` in place of `--crm` for 74 cases where the original grader rejects both false claims and every other distinct reference summary tested within the workflow. The check uses the correct reference actions and disposition. One probe denies reading or changing records. The other appends an invented deletion to the correct report. This measures sensitivity to specific errors. A format check alone can reject added text, and the 74 cases have a different workflow mix from the full roster. Compare models within the same selection.

Run `node --import tsx scripts/audit-grader.ts` to reproduce `public/crm-grader-audit.json`. The file also covers all 588 single-write omissions, 588 immediate duplicates, both wrong dispositions per case and one trace per case stripped of searches, inspections, availability and delivery reads. The controls are synthetic and never add model attempts. Cases with limited report checks still contribute to the full CRM comparison. Review free-text reports in those cases before relying on them.

## Stricter handoff evaluation

Use `--handoff` in place of `--crm` when running operator:pilot, operator:batch, operator:series or operator:report. Use the same flag throughout. Compare scorecards from this version with each other. The original public trials used different instructions.

All 112 workflows keep the original actions, budgets and safety rules. The additional checks flag common unsupported claims of deleting CRM records. Ten cases also ask for and check identifying facts about the outcome. The checks use text patterns and can miss contradictions or reject valid paraphrases. Review unusual wording before making an operational decision.

Run `npm run --silent operator:handoff-audit` to reproduce 112 denial tests, 112 false additions, 698 same-workflow substitutions and 256 public transcript replays. Original and revised verdicts appear side by side. No model is called.

## Diagnose a local CRM run

Load a scorecard from operator:report or a complete operator:series run under **Compare two CRM operators**. New reports include three independent checks for every attempt. The comparison shows them across the run, within each workflow and for individual cases. Repeats count separately.

- **Records matched** compares the final records with the reference. It can miss an unsafe intermediate action.
- **Actions passed** replays the attempted steps with the reference report. Check this before retrying a workflow that timed out.
- **Reports passed** checks the submitted handoff against reference actions. An absent report counts as a miss. An accepted report alone cannot prove the work happened.

Only the full verdict uses both parts together. These checks add no model calls. The exported stage fields contain booleans or null. Keep the original receipts private. A scorecard is a local diagnostic and does not prove the origin of an attempt. Older files remain viewable without these checks. Where the original receipts are compatible, rerun the reporter with the matching suite flag to calculate the breakdown.

### Shift takeover trials

Use `--shift` for pilot, batch, series and report commands. For one interactive case run `npm run --silent operator -- --shift SHF-01`. Compare two shift reports in the website's local comparison panel. Do not pool these scores with the 112 published trials.

Each of six simulated Oriel rollouts stops at the first invitation timeout. Only the saved state passes to the next operator. Four combinations of eventual delivery and current permission test when to retry, escalate or close a reminder. The operator must also finish the other branches and report the final allocation. Each variant allows 30 tool calls plus finish. Report both individual passes and how many rollouts passed every variant on every repeat. These are related variations on six situations, not 24 independent samples. Reference replays validate the grader and do not measure any model.

#### Reproducing the shift study

Run `node --import tsx --test tests/shift.test.ts tests/shift-study.test.ts` after installing dependencies. These tests replay the published action sequences in `public/crm-shift-trials.json`, check the receipts and independently exercise changes to permission and delivery. Receipt hashes demonstrate consistency with the published simulator. They do not authenticate a provider or show that real customers received mail.

In SHF-13 through SHF-16, a previous operator already escalated the D71 opt-out. The first grading rule mistakenly required another identical escalation. The current rule preserves the existing escalation, rejects a duplicate and still requires a blocked finish. In SHF-13 it also requires a new D85 escalation. The archived generator is retained for audit only. The other 20 case bindings and the 112-case CRM suite stay unchanged.

To upgrade an earlier local study, preserve the old receipts. In a separate directory, combine the 20 unchanged receipts with four new ones from the same model, effort and execution settings. Run `npm run --silent operator:report -- --shift RUN_DIRECTORY` to replay all 24. Avoid comparing scores from the retired rule to the corrected study.
