# Open World Bench 0.1 alpha

An open engineering evaluation platform: real tasks, observable outcomes, deterministic scoring.

The Next.js application renders the dashboard, leaderboards, comparisons, methodology, and the public registry. Every page is driven by explicitly labeled deterministic demo data — no current score measures a model.

Pure core modules under `src/core` define schemas, identity fingerprints, scoring, review metrics, confidence intervals, and resource comparisons. They have no I/O dependencies and are directly testable.

The runner abstraction under `src/runner` defines the contract an isolated execution adapter must satisfy: verified provider/model/effort identity, matching environment digests, denied network, no credentials, artifact validation, and durable run journaling. No production executor is wired in this repository; the interface fails closed until an adapter supplies runtime evidence.

Task definitions live in `benchmarks/open-world-0.1/tasks/` and environment manifests in `environments/manifests/`, both keyed by immutable content digests. Held-out grading material (gold references, hidden checks, mutation recipes, authoring notes) is intentionally not published; see `docs/contamination.md`.

The code is organized under `src/core`, `src/data`, `src/runner`, `src/components`, and `src/app`. Separate packages are deferred until independent consumers justify them.

## Release gates before a task counts as active

- Baseline failure and gold success both demonstrated.
- Meaningful mutations detected; alternate solutions tolerated.
- Repeat runs reproduce the verdict.
- Answer-leakage review passes.

## Release gates before the suite counts as real

- Isolated agent and verifier adapters with restricted network and no host credentials.
- Recorded and verified runtime model versions for every run.
- Thirty validated core tasks and ten supplemental browser tasks (the ten-task calibration set here is the alpha milestone).
