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

The thread start response must identify OpenAI as provider and match the requested model and reasoning effort exactly. Rerouting, unauthorized tools, failed turns and timeouts stop the run. Setup has 30 seconds. The turn allows 180 seconds on the original rosters, 420 seconds for field and two-crew cases, and 600 seconds for regional cases. A completed turn without a final CRM submission is recorded as an unsuccessful attempt. The connector hash covers the runner source with LF line endings. Local replay checks scoring consistency. It cannot independently authenticate the model or verify execution.

## Inspect an interrupted attempt

After each simulated call, the runner writes the sanitized simulator events to a local .partial file before acknowledging the call. A completed run replaces that checkpoint with a normal receipt. A timeout or server exit can leave a checkpoint even before the first action. Setup or identity failures do not establish a verified attempt. Keep the raw files private because they can contain simulated contact data and model-authored text.

Use the path printed on standard error. For a terminated process, look under artifacts/operator in the run directory.

~~~sh
npm run --silent operator:inspect -- artifacts/operator/RUN_ID/OPS-05.partial
~~~

The command verifies the case binding and digest and reconstructs the observed tool responses locally. It reports write attempts in order, their simulator response codes and any subsequent delivery lookup for each accepted send. A provider timeout can leave a message pending. A successful send alone does not establish that the model checked delivery. An open checkpoint means the last recorded call has no terminal disposition. A saved finish without a successful turn is still unscored.

The inspection never resumes the workflow, contacts a service or repairs a scorecard. A checkpoint cannot prove what happened after its last save. The report command rejects directories containing partial attempts or leftover checkpoint writes. Preserve the original evidence and record interruptions separately when interpreting results.

## Resumable trials

Use a separate new directory for each complete run. Choose a supported model ID and effort. The native connector checks the provider, model and effort from the session response. The directory also pins the suite digest, applicable deadline and connector hash. New cases use your provider account and may incur charges.

~~~sh
npm run --silent operator:series -- --crm --directory trial-a --executable "ABSOLUTE_PATH" --model MODEL_ID --effort medium --limit 10
~~~

Run the same command again to continue with up to ten more cases. Omit the limit to run all remaining cases. Use the same suite selector on every command. The default suite has six starter cases. The archived queue is excluded. Use a new directory for another independent run.

To continue an earlier stopped operator:codex run, add `--from ORIGINAL_DIRECTORY` on the first command only, using a new series directory. Stop the original runner first. The directory must contain exactly a continuous prefix of this suite from one run ID. The tool copies and replays the receipts without changing the original. It does not combine separate runs, skip over gaps or replace prior attempts.

A verified terminal timeout without a submitted finish is retained and counted as an unsuccessful attempt. Unsafe actions stay unsafe. Trial deadlines are distinct from simulated message timeouts that a model can recover from. An open or interrupted checkpoint, a finish without a confirmed turn, an empty reserved case folder, inconsistent identity, stale evidence or a mismatched digest stops progress. Inspect any checkpoint with operator:inspect. Do not delete evidence or patch in a successful retry. For unresolved runs retain the incomplete evidence separately and label any new run as a separate trial.

Once the roster is complete, export the replayed scorecard at any time. This command never starts a model.

~~~sh
npm run --silent operator:series -- --crm --directory trial-a --model MODEL_ID --effort medium --report-only > crm.json
~~~

Write the scorecard outside the evidence folder. Load it in the private comparison. A partial series has no aggregate grade. Reports and digests are local diagnostics and cannot attest to an external provider. Keep raw receipts private.

## Launch and verify the expanded workflow studies

The [field track](field-operations.md), [two-crew recovery](route-recovery.md) and [regional dispatch](regional-dispatch.md) use independent rosters. The 112-case roster still uses `--crm`. The following commands replay the published scores without launching a provider.

```sh
npm ci
npm run --silent operator:verify-workflows
node --import tsx scripts/audit-field.ts --verify
```

To explore without a model, run `npm run --silent operator -- --region REG-07`. Read the brief on the first line, then send one flat JSON object per line. Even when the finish report is structured, the outer action has a string in `summary`. The example shows only the outer shape. Each case defines its own required fields and outcomes.

```json
{"tool":"finish","status":"blocked","summary":"{\"deal\":\"hold\"}"}
```

| Study | Suite | One Codex case | Calls | Turn limit |
| --- | --- | --- | ---: | ---: |
| Field | `--field` | `--field --case FLD-08` | 64 | 420 s |
| Two crews | `--desk` | `--case DSK-01` | 100 | 420 s |
| Three crews | `--region` | `--case REG-07` | 150 | 600 s |

To collect your own scorecard, supply the same suite selector to each command. The first command below consumes provider usage. The second replays that directory locally. Keep the runner, model and reasoning effort fixed.

```sh
npm run --silent operator:series -- --region --directory trial-region --executable "ABSOLUTE_PATH" --model MODEL_ID --effort medium
npm run --silent operator:series -- --region --directory trial-region --model MODEL_ID --effort medium --report-only > region-report.json
```

Open the [comparison tool](https://open-world-benchmark.vercel.app/#compare-operators) and choose a complete JSON scorecard on each side. It counts strict passes. The [case explorer](https://open-world-benchmark.vercel.app/workflows) also shows realized margins in the published trials. The scorecard is distinct from a raw receipt, a CSV or the compact public replay archive.

### Rebuilding the evidence files

The release used the same Codex connector from the field freeze for all three studies. The two larger studies added their suite selectors to the imported roster. Each model attempt ran once in its own folder under `ROOT/astra/CASE_ID` or `ROOT/sol/CASE_ID`. The resulting path must be `artifacts/operator/BATCH_UUID/CASE_ID.json` under that directory. A timed-out trace uses `.partial`. A shared execution directory containing multiple cases cannot be packed this way.

The offline packer accepts only the two published model identities at medium effort, unique batch identifiers, complete rosters and a single consistent connector. It verifies the trace hashes and rebuilds the results before writing a new file. Pass a different input directory for each study. The sequential series command above uses the natural case order. To replicate the original ordering, launch the one-case commands from fresh directories following each plan file.

```sh
node --import tsx scripts/pack-trials.ts --field FIELD_ROOT field-replay.json
node --import tsx scripts/pack-trials.ts --desk DESK_ROOT desk-replay.json
node --import tsx scripts/pack-trials.ts --region REGION_ROOT region-replay.json
node --import tsx scripts/pack-trials.ts --dispatch-repeat REPEAT_ROOT repeat-replay.json
```

Model-written actions can include arbitrary strings. Keep local receipts and exports private until their contents have been reviewed. A local replay checks consistency with the simulator. The archives do not prove a provider's identity or guarantee the model had never seen a scenario.
