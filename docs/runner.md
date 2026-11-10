# Runner and isolation

The coordinator verifies configured provider/model/effort/version and harness ID/version before execution. Agent and verifier workspaces must differ, match the snapshot digest, deny network, and contain no credentials or evaluator files. Adapter implementations must establish these properties with runtime evidence. Adapter assertions alone are not proof of isolation.

The standardized worker is a fixed synthetic configuration (`gamma`, XHigh effort): fresh context, max four simultaneous reservations and eight lifetime delegations. Workers cannot delegate. Zero worker usage is valid. Orchestrator settings are tracked separately from worker settings.

Artifacts are applied to a pristine verifier workspace. The environment adapter must reject unsafe paths, symlinks, writes outside the candidate allowlist, evaluator changes, and mismatched content hashes. A production adapter is not yet enabled; the interface fails closed until supplied with a verified isolated environment.

No live model benchmark runs have been authorized by task activation. External-service fixtures must be deterministic. Historical snapshot provisioning can access dependency registries before the evaluation network is disabled.

`executeRun` requires a trusted registry entry keyed by the complete run-identity digest, an active task, matching calibration/environment/grader bindings, a matching harness digest, and an atomic durable run-ID reservation. A result is not journaled as verified until both workspaces are destroyed. Cleanup and original execution errors are retained together. The untrusted candidate process must not read the verifier in either workspace; a verifier adapter uses a trusted controller outside that process/VM.

`artifacts.ts` validates whole manifests and candidate artifacts before upload, including path/hash/byte limits, regular-file inventory, protected paths, task allowlists, and dependency/configuration change rejection. It never executes source. `calibration.ts` requires a separately trusted expected plan digest, globally distinct reference artifacts, precise intended failed-check sets, and grader-bound leakage review. All unit-test executor evidence is mock-only, not historical calibration proof.

The Vercel Sandbox smoke probe (`scripts/verify-isolation.ts`) verifies Linux execution with outbound denial and no credential-named environment variables. This is a limited infrastructure probe, not proof of every filesystem credential source or a complete historical-task adapter. Hidden assertions must remain outside the candidate VM. Candidate-supplied counters or verdicts cannot establish provider-side safety.
