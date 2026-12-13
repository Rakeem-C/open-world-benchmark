# Running a local CRM operator

Use a trusted local Node.js module to translate the simulator's JSON lines into calls to your local model. Run from the project root after installing the dependencies. The default suite has six cases and one repeat. Use `--full` for all 50 and `--repeats` for 1 through 100 complete passes.

```sh
npm run --silent operator:batch -- --connector ./local.mjs
npm run --silent operator:batch -- --connector ./local.mjs --full --repeats 2 --timeout-ms 180000 --out artifacts/operator
```

Each attempt starts a fresh Node process with an empty environment, no shell and discarded stderr. **Only run trusted code.** The connector has the user's file and network permissions. It must keep model state separate across attempts, avoid reading fixtures or receipts and use synthetic data only. Do not provide credentials. Receipts include valid actions and final summaries, so keep sensitive information out of them.

## Connector protocol

The first stdin line is a JSON brief with the request, simulated time, budget, tool schemas, finish format and rules. Emit a single flat action on stdout as a UTF-8 JSON line of at most 8,192 bytes before the newline. Wait for the next stdin line before acting again. Each tool response contains `done: false`, `result`, `remaining` and `now`. A schema error consumes one step. When `remaining` reaches zero, only a valid finish is allowed. After a valid finish line the runner closes the input stream. Exit successfully before the deadline. Do not emit any more bytes or expect an acknowledgement. A nonzero exit, extra output or missing final newline invalidates the batch. The host-v2 and offline-v2 modes keep these runs separate from older receipts.

Save this smoke test as `local.mjs` to check the transport. It reads availability once and finishes with a pending status. It does not attempt the requested work.

```js
import { createInterface } from "node:readline";

const input = createInterface({ input: process.stdin });
let brief;
for await (const line of input) {
  const message = JSON.parse(line);
  if (!brief) {
    brief = message;
    console.log(JSON.stringify({ tool: "availability" }));
  } else {
    console.log(
      JSON.stringify({
        tool: "finish",
        status: "pending",
        summary: `Availability check returned. No changes made. ${message.remaining} steps left.`,
      }),
    );
    break;
  }
}
```

For a real run, keep the brief and action history in that process. Supply each new simulated result to the model and print its chosen action. Reserve stdout for protocol messages. If the connector itself fails, exit with a nonzero code before emitting further output.

## Replaying a batch

The runner prints a JSON summary. Pass every directory in `dirs` to the reporter in the returned order. Use `--crm` on both commands for all 112 public cases, or `--full` for the original 50. For example, in PowerShell you can run and replay two repeats together.

```powershell
$batch = npm run --silent operator:batch -- --connector ./local.mjs --full --repeats 2
if ($LASTEXITCODE -ne 0) { throw "Inspect batch failures before scoring" }
$dirs = ($batch | ConvertFrom-Json).dirs
npm run --silent operator:report -- --full @dirs
```

Each repeat gets a new directory under `artifacts/operator` by default. Its name combines a batch UUID with a repeat number. Each receipt binds the case to its fixture and stores an ID that survives directory renames. Replay verifies the recorded outcomes. The receipts cannot establish model identity or independent execution.

| Exit code | Meaning                                                                                                                                                                                                             |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0         | Every attempt has a receipt. Check `failures` for blank lines, clean exits without a finish, malformed JSON, oversized output or budget overruns. These remain in the score with any earlier actions preserved.     |
| 1         | Bad configuration or interrupted runner. Discard partial results.                                                                                                                                                   |
| 2         | A connector failed to start, exited abnormally, broke final framing or exceeded the wall-clock limit. The batch continues recording attempts, but the reporter rejects affected directories. Fix the problem and rerun the entire batch. |

The wall-clock limit defaults to 120,000 ms per attempt, including startup. A simulated tool timeout is an in-world result the operator can handle within its remaining budget.

## Offline controls

Use the optional offline mode to measure self-contained policies or replay controls with no network and no access to the benchmark directory. A connector that needs an external model API cannot use this mode directly. Use reviewed code only. A Linux namespace shares the host kernel, and the runner does not attest to model identity.

Use x86-64 Ubuntu with a regular user, Python 3.11+, bubblewrap with user namespaces enabled and the system libraries required by Node. On Windows use the Ubuntu WSL distribution. From the kit directory in Ubuntu, prepare the pinned Node runtime once. This setup step uses the network and verifies the archive digest.

~~~sh
sh scripts/prepare-node-runtime.sh
~~~

Run the batch from the kit directory in your usual terminal. The smoke test above works with either mode.

~~~sh
npm run --silent operator:batch -- --connector ./local.mjs --offline --full
~~~

Use a single nonempty ES module up to 1 MiB with only Node built-ins. Each trial starts in a new network, PID, mount, user, IPC and UTS namespace. The launcher checks the runtime and namespace setup before releasing the CRM brief. It mounts the policy and runtime read-only and provides 8 MiB of temporary space. The time limit includes startup and cannot exceed 120 seconds. The launcher also caps CPU time at 12 seconds per process. If setup fails, the runner does not retry on the host.

Each batch receipt includes the execution mode, timeout and connector SHA-256. Reports reject mixtures of settings or connector files across repeats. These fields describe the supplied entry file. They cannot verify the identity of a model behind the connector, its dependencies or the truth of a self-reported run.

## Check the offline runner

After preparing the pinned runtime, run **npm run --silent operator:verify-offline** from the kit root. The command checks nine Linux controls twice. It then starts twelve isolated processes, one per case across two repeats of the recovery suite. A fixed policy handles the two-order brief using simulated tool observations, with no model or service calls. The policy checks its read-only work directory and fresh temporary directory and waits for EOF after finish. A separate process replays both batches. The command prints evidence only after all twelve attempts pass. The underlying receipts remain under artifacts/operator.

A failed probe means the Linux prerequisites are unavailable. A failed batch can also indicate a missing pinned runtime or a process that took longer than 15 seconds. A replay failure indicates incomplete or inconsistent evidence. Never interpret a failed check as successful isolation. This check does not certify arbitrary code, the online Codex connector or historical engineering tasks.

## Report grading coverage

Use `--screened` in place of `--crm` for 74 cases where the original grader rejects both false claims and every other distinct reference summary tested within the workflow. The check uses the correct reference actions and disposition. One probe denies reading or changing records. The other appends an invented deletion to the correct report. This measures sensitivity to specific errors. A format check alone can reject added text, and the 74 cases have a different workflow mix from the full roster. Compare models within the same selection.

Run `node --import tsx scripts/audit-grader.ts` to reproduce `public/crm-grader-audit.json`. The file also covers all 588 single-write omissions, 588 immediate duplicates, both wrong dispositions per case and one trace per case stripped of searches, inspections, availability and delivery reads. The controls are synthetic and never add model attempts. Cases with limited report checks still contribute to the full CRM comparison. Review free-text reports in those cases before relying on them.

## Longer CRM shifts

Use one selector from `--field` (48 cases), `--desk` (16) and `--region` (12). These suites leave the 112 cases in `--crm` unchanged. The direct batch connector defaults to a 120-second timeout. To match the published turn limits, use `--timeout-ms 420000` for field or desk and `--timeout-ms 600000` for region in trusted host mode. The separate offline runner caps the timeout at 120 seconds. Label shorter runs accordingly. See the [Codex guide](operator-codex.md) for the connector used for the archived trials.
