$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
$files=@('src/operations/public-roster.ts','tests/crm-roster.test.ts','src/operations/stage-audit.ts','tests/stage-audit.test.ts','operator-kit/package.json','operator-kit/package-lock.json','operator-kit/README.md','LICENSE','src/core/schema.ts','src/operations/engine.ts','src/operations/types.ts','src/operations/scenarios.ts','src/operations/evaluate.ts','src/operations/scorecard.ts','scripts/operator.ts','scripts/operator-pilot.ts','scripts/operator-report.ts','tests/operations-engine.test.ts','tests/operations-evaluation.test.ts','tests/operations-scenarios.test.ts')
$files+=@('docs/operator-batch.md','scripts/operator-batch.ts','tests/operations-catalog.test.ts','tests/operations-batch.test.ts','src/operations/import-report.ts','src/operations/catalog.ts','src/operations/case-judge.ts','src/operations/cases/contract.ts','src/operations/cases/identity.ts','src/operations/cases/outreach.ts','src/operations/cases/calendar.ts','src/operations/cases/pipeline.ts','src/operations/cases/delivery.ts','src/operations/cases/handoff.ts','src/operations/cases/inbox.ts')
$files+=@('scripts/operator-offline.py','scripts/linux-probe-driver.py','scripts/prepare-node-runtime.sh')
$files+=@('src/operations/review.ts','src/operations/study.ts','scripts/verify-study.ts','public/crm-study.json','public/crm-workflows.json','tests/operations-study.test.ts')
$files+=@('src/operations/series.ts','scripts/operator-series.ts','tests/series.test.ts','scripts/operator-codex.mjs','tests/operations-codex.test.ts','docs/operator-codex.md','tests/operator-compare.test.ts')
$files+=@('src/operations/checkpoint.ts','scripts/operator-inspect.ts','tests/operations-checkpoint.test.ts')
$files+=@('src/operations/write-audit.ts','scripts/audit-writes.ts')
$files+=@('src/operations/recovery.ts','src/operations/recovery-study.ts','scripts/verify-recovery.ts','tests/operations-recovery.test.ts','public/crm-recovery.json')
$files+=@('scripts/verify-offline.ts','scripts/recovery-control.mjs','scripts/probe-linux-isolation.sh')
$files+=@('scripts/operator-suites.ts','scripts/recovery-connector.mjs.txt','src/operations/dispatch.ts','tests/operations-dispatch.test.ts','tests/operations-dispatch-cli.test.ts')
$files+=@('src/operations/dispatch-study.ts','scripts/verify-dispatch.ts','scripts/dispatch-control.mjs','public/crm-dispatch.json','tests/operations-dispatch-study.test.ts')
$files+=@('src/operations/queue.ts','src/operations/queue-study.ts','scripts/verify-queue.ts','tests/operations-queue.test.ts','public/crm-queue.json')
$files+=@('src/operations/meeting.ts','tests/meeting-cli.test.ts','src/operations/depth.ts','tests/meeting-handoff.test.ts')
$files+=@('src/operations/meeting-study.ts','tests/meeting-study.test.ts','scripts/verify-meeting.ts','public/crm-meeting.json')
$files+=@('src/operations/portfolio.ts','tests/portfolio-cli.test.ts')
$files+=@('src/operations/portfolio-solver.ts','src/operations/portfolio-study.ts','scripts/verify-portfolio.ts','tests/portfolio.test.ts','tests/portfolio-study.test.ts','public/crm-portfolio.json')
$files+=@('src/operations/judgment.ts','tests/judgment-cli.test.ts')
$files+=@('src/operations/judgment-study.ts','tests/judgment-study.test.ts','scripts/verify-judgment.ts','tests/judgment.test.ts','public/crm-judgment.json')
$files+=@('src/operations/judgment-repeats.ts','tests/judgment-repeats.test.ts','src/operations/paired-study.ts','public/crm-pairs.json','public/crm-judgment-repeats.json','scripts/verify-repeats.ts')
$files+=@('src/operations/cascade.ts','src/operations/cascade-study.ts','tests/cascade.test.ts','tests/cascade-study.test.ts','scripts/verify-cascade.ts','public/crm-cascade.json')
$files+=@('src/operations/resync.ts','src/operations/resync-study.ts','tests/resync.test.ts','tests/resync-study.test.ts','scripts/verify-resync.ts','public/crm-resync.json')
$files+=@('src/operations/renewal.ts','src/operations/renewal-study.ts','tests/renewal.test.ts','tests/renewal-study.test.ts','scripts/verify-renewal.ts','public/crm-renewal.json')
$files+=@('src/operations/receipts.ts','src/operations/receipt-study.ts','tests/receipts.test.ts','tests/receipt-study.test.ts','public/crm-receipts.json')
$files+=@('src/operations/grader-audit.ts','scripts/audit-grader.ts','src/operations/screened.ts','public/crm-grader-audit.json','tests/grader-audit.test.ts')
$files+=@('src/operations/handoff.ts','tests/handoff-controls.test.ts','scripts/audit-handoff.ts','public/crm-handoff-audit.json')
$files+=@('src/operations/handoff-study.ts','public/crm-handoff-trials.json','tests/handoff-study.test.ts')
$files+=@('src/operations/shift.ts','tests/shift.test.ts')
$files+=@('src/operations/shift-study.ts','public/crm-shift-trials.json','tests/shift-study.test.ts')
# Include the frozen field, dispatch and diagnostic materials. Leave out any local model data.
$files+=@('docs/field-operations.md','docs/route-recovery.md','docs/regional-dispatch.md','public/crm-field-plan.json','public/crm-desk-plan.json')
$files+=@('public/crm-region-plan.json','public/crm-field-controls.json','public/crm-field-trials.json','public/crm-desk-trials.json','public/crm-region-trials.json')
$files+=@('public/crm-shift-diagnostics.json','public/crm-run-times.json','public/crm-dispatch-repeat-plan.json','public/crm-dispatch-2.json','public/crm-dispatch-3.json')
$files+=@('public/crm-workflow-trials.csv','public/crm-dispatch-rounds.csv','scripts/audit-field.ts','scripts/pack-trials.ts','scripts/verify-workflows.ts')
$files+=@('scripts/prepare-shift-probe.mjs','scripts/shift-diagnostic.mjs.txt','src/operations/desk.ts','src/operations/desk-checks.ts','src/operations/desk-routing.ts')
$files+=@('src/operations/desk-study.ts','src/operations/region-routing.ts','src/operations/call-study.ts','src/operations/shift-interruptions.ts','src/operations/trial-evidence.ts')
$files+=@('src/operations/field-audit.ts','src/operations/field.ts','src/operations/field-contract.ts','src/operations/field-dispatch.ts','src/operations/field-leads.ts')
$files+=@('src/operations/field-metrics.ts','src/operations/field-renewal.ts','src/operations/field-rollout.ts','src/operations/field-study.ts','src/operations/dispatch-value.ts')
$files+=@('src/operations/workflow-window.ts','src/operations/workflow-evidence.ts','src/operations/trial-cases.ts','src/operations/dispatch-repeats.ts','tests/desk.test.ts')
$files+=@('tests/desk-routing.test.ts','tests/region.test.ts','tests/region-routing.test.ts','tests/field.test.ts','tests/field-dispatch.test.ts')
$files+=@('tests/field-leads.test.ts','tests/field-renewal.test.ts','tests/field-rollout.test.ts','tests/shift-interruptions.test.ts','tests/call-study.test.ts')
$files+=@('tests/workflow-evidence.test.ts','tests/dispatch-repeats.test.ts')
$files+=@('src/operations/usage-window.ts','src/operations/tool-profile.ts','tests/tool-profile.test.ts','public/crm-tool-use.csv')
if(($files|Sort-Object -Unique).Count -ne $files.Count){throw 'Duplicate kit entry'}
Add-Type -AssemblyName System.IO.Compression
$public=New-Item -ItemType Directory -Path (Join-Path $root 'public') -Force
$target=Join-Path $public.FullName 'open-world-operator.zip'
$buffer=[IO.MemoryStream]::new()
$zip=[IO.Compression.ZipArchive]::new($buffer,[IO.Compression.ZipArchiveMode]::Create,$true)
try {
 foreach($path in $files){
   $name=$path -replace '^operator-kit/',''
   $entry=$zip.CreateEntry($name)
   $entry.LastWriteTime=[DateTimeOffset]::Parse('2026-01-01T00:00:00Z')
   $bytes=[Text.Encoding]::UTF8.GetBytes([IO.File]::ReadAllText((Join-Path $root $path)).Replace("`r`n","`n"))
   $stream=$entry.Open()
   try{$stream.Write($bytes,0,$bytes.Length)} finally{$stream.Dispose()}
 }
} finally {$zip.Dispose()}
[IO.File]::WriteAllBytes($target,$buffer.ToArray())
$buffer.Dispose()
Get-FileHash $target
