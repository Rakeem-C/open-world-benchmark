# Open World Bench

Open World Bench evaluates whether agents can carry out CRM workflows from the operator’s request through the resulting records, customer communications and final report. The separate engineering track measures changes to the software itself.

## CRM operations

The homepage replays 50 public scenarios across seven workflow groups with complete, incomplete and unsafe examples. The [full model trial file](public/crm-workflows.json) records the simulated actions and judgments, including the [original six handoffs](public/crm-study.json). The [operator kit](operator-kit/README.md) explains the JSON tool protocol, full-suite pilot and scorecard. Run it from this repository or use the [standalone ZIP](public/open-world-operator.zip). Rebuild the ZIP using PowerShell 7 with scripts/package-operator.ps1 after changing any bundled file.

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
