# Open World Bench

An open engineering evaluation platform. Next.js / TypeScript dashboard over deterministic demo data, a versioned task suite derived from real engineering work, deterministic scoring and statistics, and an isolated-runner contract that fails closed until an adapter proves isolation.

This repository contains the public surface of the benchmark: task manifests, environment manifests, scoring code, methodology, and the dashboard. Held-out grading material (gold references, hidden checks, mutation recipes, authoring notes) is deliberately not published — see `docs/contamination.md`.

## Status

Alpha. The dashboard runs on explicitly labeled synthetic results — **no current score measures a model**. All ten calibration tasks are drafts until baseline/gold/mutation/reproducibility/leakage validation passes. See `docs/architecture.md` for the release gates.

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
