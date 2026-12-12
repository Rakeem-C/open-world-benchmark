# Run a Codex CRM trial

This opt-in command uses a trusted, signed-in native Codex executable with experimental app-server support. It sends synthetic CRM briefs and simulated action results to the model provider. Each case consumes account usage and may incur costs. Use a clean profile without custom instructions or connected servers. Keep credentials out of command arguments and prompts.

Replace the executable path and model ID with values available to your account. On Windows use the absolute path to the native codex.exe file. Omitting the case selects OPS-01.

```sh
npm run --silent operator:codex -- --executable "/absolute/path/to/codex" --model MODEL_ID --effort medium --case OPS-01
```

For a six-case diagnostic, run the starter suite and pass the printed directory to the reporter. Replace RUN_ID with the generated directory name.

```sh
npm run --silent operator:codex -- --executable "/absolute/path/to/codex" --model MODEL_ID --effort medium --starter
npm run --silent operator:report -- artifacts/operator/RUN_ID
```

For all 50 cases, replace `--starter` with `--full` and add `--full` after the reporter's `--`. Use separate complete directories for repeats. Keep receipts private. They contain model-generated actions and final reports. Single cases and interrupted runs do not qualify as complete suites.

Each case starts a new process and ephemeral thread in an empty working directory. The runner requests no execution environments and checks for read-only mode, disabled sandbox networking and approval policy `never`. It accepts only the simulated `crm_action` tool. These settings depend on a trusted local client and do not isolate that client from your computer.

The thread start response must identify OpenAI as provider and match the requested model and reasoning effort exactly. Rerouting, unauthorized tools, failed turns and timeouts stop the run. Setup has 30 seconds and the turn has 180 seconds. A completed turn without a final CRM submission is recorded as an unsuccessful attempt. The connector hash covers the runner source with LF line endings. Local replay checks scoring consistency. It cannot independently authenticate the model or verify execution.

## Inspect an interrupted attempt

After each simulated call, the runner writes the sanitized simulator events to a local .partial file before acknowledging the call. A completed run replaces that checkpoint with a normal receipt. A timeout or server exit can leave a checkpoint even before the first action. Setup or identity failures do not establish a verified attempt. Keep the raw files private because they can contain simulated contact data and model-authored text.

Use the path printed on standard error. For a terminated process, look under artifacts/operator in the run directory.

~~~sh
npm run --silent operator:inspect -- artifacts/operator/RUN_ID/OPS-05.partial
~~~

The command verifies the case binding and digest and reconstructs the observed tool responses locally. It reports write attempts in order, their simulator response codes and any subsequent delivery lookup for each accepted send. A provider timeout can leave a message pending. A successful send alone does not establish that the model checked delivery. An open checkpoint means the last recorded call has no terminal disposition. A saved finish without a successful turn is still unscored.

The inspection never resumes the workflow, contacts a service or repairs a scorecard. A checkpoint cannot prove what happened after its last save. The report command rejects directories containing partial attempts or leftover checkpoint writes. Preserve the original evidence and record interruptions separately when interpreting results.
