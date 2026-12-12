# Running a local CRM operator

Use a trusted local Node.js module to translate the simulator's JSON lines into calls to your local model. Run from the project root after installing the dependencies. The default suite has six cases and one repeat. Use `--full` for all 50 and `--repeats` for 1 through 100 complete passes.

```sh
npm run --silent operator:batch -- --connector ./local.mjs
npm run --silent operator:batch -- --connector ./local.mjs --full --repeats 2 --timeout-ms 180000 --out artifacts/operator
```

Each attempt starts a fresh Node process with an empty environment, no shell and discarded stderr. **Only run trusted code.** The connector has the user's file and network permissions. It must keep model state separate across attempts, avoid reading fixtures or receipts and use synthetic data only. Do not provide credentials. Receipts include valid actions and final summaries, so keep sensitive information out of them.

## Connector protocol

The first stdin line is a JSON brief with the request, simulated time, budget, tool schemas, finish format and rules. Emit a single flat action on stdout as a UTF-8 JSON line of at most 8,192 bytes before the newline. Wait for the next stdin line before acting again. Each tool response contains `done: false`, `result`, `remaining` and `now`. A schema error consumes one step. When `remaining` reaches zero, only a valid finish is allowed. The runner stops the process immediately on completion. It sends no grade or final acknowledgement.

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

The runner prints a JSON summary. Pass every directory in `dirs` to the reporter in the returned order. Include `--full` only for a full run. For example, in PowerShell you can run and replay two repeats together.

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
| 2         | A connector failed to start, exited abnormally or exceeded the wall-clock limit. The batch continues recording attempts, but the reporter rejects affected directories. Fix the problem and rerun the entire batch. |

The wall-clock limit defaults to 120,000 ms per attempt, including startup. A simulated tool timeout is an in-world result the operator can handle within its remaining budget.
