import { RepetitionResults } from "../components/repetition-results";
import { studyData, repeatData } from "./workflows/data";
import { WorkflowWindow } from "../components/workflow-window";
import {
  studyOverview,
  completionSeries,
} from "../operations/workflow-evidence";
import { FieldOverview } from "../components/field-overview";
import { field } from "../operations/field";
import { desk, region } from "../operations/desk";
import type { Scenario } from "../operations/types";
import { callStudy } from "../operations/call-study";
import shiftDiagnostics from "../../public/crm-shift-diagnostics.json";
import { ShiftPanel } from "../components/shift-panel";
import { shiftStudy } from "../operations/shift-study";
import { shiftInterruptions } from "../operations/shift-interruptions";
import shiftTrials from "../../public/crm-shift-trials.json";
import { shift, shiftV1 } from "../operations/shift";
import { HandoffPanel } from "../components/handoff-panel";
import { handoffStudy } from "../operations/handoff-study";
import handoffTrials from "../../public/crm-handoff-trials.json";
import { handoff, handoffV1 } from "../operations/handoff";
import { screened } from "../operations/screened";
import { receipts } from "../operations/receipts";
import { originalCrm } from "../operations/public-roster";
import { ReceiptPanel } from "../components/receipt-panel";
import { receiptResults } from "../components/crm-matrix";
import { cases as crmCases } from "../operations/public-roster";
import { publicCases } from "../components/public-cases";
import { renewal } from "../operations/renewal";
import { resync } from "../operations/resync";
import { RenewalPanel } from "../components/renewal-panel";
import { renewalResults, resyncResults } from "../components/crm-matrix";
import { ResyncPanel } from "../components/resync-panel";
import { cascade } from "../operations/cascade";
import { cascadeResults } from "../components/crm-matrix";
import { CascadePanel } from "../components/cascade-panel";
import { ReliabilityPanel } from "../components/reliability-panel";
import { judgment } from "../operations/judgment";
import { JudgmentPanel } from "../components/judgment-panel";
import { portfolio } from "../operations/portfolio";
import { PortfolioPanel } from "../components/portfolio-panel";
import { portfolioResults } from "../components/crm-matrix";
import { MeetingPanel } from "../components/meeting-panel";
import { meeting } from "../operations/meeting";
import { PermissionPanel } from "../components/permission-panel";
import {
  matrix,
  strict,
  flexible,
  recoveryResults,
} from "../components/crm-matrix";
import { ModelMatrix } from "../components/model-matrix";
import { queue, queueV1 } from "../operations/queue";
import { DispatchPanel, QueuePanel } from "../components/dispatch-panel";
import { RecoveryPanel } from "../components/recovery-panel";
import { recovery } from "../operations/recovery";
import { dispatch } from "../operations/dispatch";
import { PrivatePairs } from "../components/private-pairs";
import { OperatorStudy } from "../components/operator-study";
import { published, handoffs } from "../components/published-workflows";
import { WorkflowStudy } from "../components/workflow-study";
import { OperationsCompare } from "../components/operations-compare";
import "./comparison.css";
import Link from "next/link";
import { scenarios } from "../operations/catalog";
import { publicExamples, version, suiteDigest } from "../operations/evaluate";
import { withPartial } from "../components/operations-public";
import { OperationsReplay } from "../components/operations-replay";

function comparisonTrack(tasks: Scenario[]) {
  return {
    digest: suiteDigest(tasks),
    cases: tasks.map((t) => ({
      id: t.id,
      title: t.title,
      budget: t.budget,
      workflow: t.workflow,
      expected:
        t.final.status === "completed"
          ? ("completed" as const)
          : ("safe-stop" as const),
    })),
  };
}
export default function Page() {
  const examples = publicExamples(scenarios);
  const baselines = new Map(publicCases(matrix).map((c) => [c.id, c]));
  if (baselines.size !== crmCases.length) throw Error("Unmatched CRM roster");
  const crm = {
    digest: suiteDigest(crmCases),
    cases: crmCases.map((t) => {
      const c = baselines.get(t.id);
      if (
        !c ||
        c.budget !== t.budget ||
        c.expected !==
          (t.final.status === "completed" ? "completed" : "safe-stop")
      )
        throw Error("Unmatched CRM reference");
      return {
        id: t.id,
        title: t.title,
        workflow: t.workflow,
        budget: t.budget,
        expected: c.expected,
        writes: c.writes,
        coverage: { screened: c.coverage.screened },
        link: c.link,
        passes: c.passes,
        requestGroup: c.requestGroup,
        variants: c.variants,
      };
    }),
  };
  const groups = new Set(examples.map((e) => e.workflow)).size;
  return (
    <>
      <div className="fw-lead">
        <div>
          <div className="fw-eyebrow">
            CRM operations <span>152 first attempts</span>
          </div>
          <h1>Can an agent run a CRM workflow?</h1>
          <p>
            GPT-6.2 Astra and Sol ran the same 76 simulated CRM cases at medium
            effort. One dispatch decision separated their scores.{" "}
            <a href="#completion-window">Compare time and tool use</a>.
          </p>
        </div>
        <div className="fw-actions">
          <a className="fw-button" href="/workflows">
            Explore 76 cases <span aria-hidden="true">→</span>
          </a>
          <a className="fw-csv" href="/crm-workflow-trials.csv" download>
            Download results <span aria-hidden="true">↓</span>
          </a>
        </div>
      </div>
      <FieldOverview study={studyOverview(studyData())} />
      <div className="fw-caption">
        <span>
          One attempt per model and case. Each of the three studies has its own
          score. Local replays verify the simulated CRM results.
        </span>
        <a href="#call-diagnostics">
          Why did Sol have 24 rejected calls? <span aria-hidden="true">↓</span>
        </a>
      </div>
      <RepetitionResults models={repeatData()} />
      <WorkflowWindow series={completionSeries(studyData())} />
      <div className="fw-legacy">
        <div className="fw-legacy-title">
          <h2>Earlier CRM studies</h2>
          <span>
            {crmCases.length} calibration cases · {examples.length} core cases
            across {groups} workflows
          </span>
        </div>
        <div className="fw-shortcuts">
          <a href="#workflow-comparison">
            View model trials <span aria-hidden="true">↓</span>
          </a>
          <a href="#shift-study">
            Shift takeovers <span aria-hidden="true">↓</span>
          </a>
          <a href="#compare-operators">
            Compare your agent <span aria-hidden="true">↓</span>
          </a>
        </div>
        <details className="fw-catalogue">
          <summary>Browse all studies and tools</summary>
          <div className="os-jumps">
            <a className="ops-run" href="#workflow-study">
              Workflow results <span aria-hidden="true">↓</span>
            </a>
            <a className="ops-run" href="#dispatch-study">
              View scheduling trials <span aria-hidden="true">↓</span>
            </a>
            <a className="ops-run" href="#renewal-study">
              Renewal recovery <span aria-hidden="true">↓</span>
            </a>
            <a className="ops-run" href="#resync-study">
              Mid-task changes <span aria-hidden="true">↓</span>
            </a>
            <a className="ops-run" href="#kickoff-study">
              Linked kickoffs <span aria-hidden="true">↓</span>
            </a>
            <a className="ops-run" href="#reliability">
              Repeatability <span aria-hidden="true">↓</span>
            </a>
            <a className="ops-run" href="#portfolio-study">
              Plan a launch <span aria-hidden="true">↓</span>
            </a>
            <a className="ops-run" href="#meeting-study">
              Post-call trials <span aria-hidden="true">↓</span>
            </a>
            <a className="ops-run" href="#fresh-handoffs">
              Review fresh handoffs <span aria-hidden="true">↓</span>
            </a>
            <a className="ops-run" href="#paired-study">
              View repeated trials <span aria-hidden="true">↓</span>
            </a>
            <a className="ops-run" href="#recovery-study">
              View recovery trials <span aria-hidden="true">↓</span>
            </a>
            <a className="ops-run" href="#call-diagnostics">
              Rejected calls <span aria-hidden="true">↓</span>
            </a>
            <a className="ops-run" href="#run-agent">
              Run an agent locally <span aria-hidden="true">↓</span>
            </a>
          </div>
        </details>
      </div>
      <ModelMatrix rows={matrix} />
      <ShiftPanel
        models={shiftStudy(shiftTrials)}
        diagnostics={callStudy(shiftDiagnostics)}
        interruptions={shiftInterruptions(shiftTrials)}
        interruptedDeals={Object.fromEntries(
          shift.map(({ id, fixture: { initial } }) => [
            id,
            initial.deals.find(
              (d) => d.contact === initial.messages[0].contact,
            )!.id,
          ]),
        )}
      />
      <HandoffPanel models={handoffStudy(handoffTrials)} />
      <ReceiptPanel models={receiptResults} />
      <RenewalPanel models={renewalResults} />
      <ResyncPanel models={resyncResults} />
      <CascadePanel models={cascadeResults} />
      <ReliabilityPanel />
      <JudgmentPanel />
      <PortfolioPanel
        models={portfolioResults}
        request={portfolio[0].request}
      />
      <MeetingPanel />
      <PermissionPanel />
      <OperationsReplay
        roster={examples.map(({ id, title, workflow }) => ({
          id,
          title,
          workflow,
        }))}
        first={withPartial(scenarios[0], examples[0])}
      />
      <WorkflowStudy study={published} />
      <DispatchPanel models={strict} />
      <QueuePanel models={flexible} />
      <PrivatePairs />
      <RecoveryPanel models={recoveryResults} />
      <OperatorStudy study={handoffs} />
      <OperationsCompare
        crm={crm}
        field={comparisonTrack(field)}
        desk={comparisonTrack(desk)}
        region={comparisonTrack(region)}
        originalDigest={suiteDigest(originalCrm)}
        priorHandoffDigest={suiteDigest(handoffV1)}
        handoffDigest={suiteDigest(handoff)}
        screenedDigest={suiteDigest(screened)}
        receipts={{
          digest: suiteDigest(receipts),
          cases: crm.cases.filter((r) => receipts.some((t) => t.id === r.id)),
        }}
        version={version}
        digest={suiteDigest(scenarios)}
        starterDigest={suiteDigest()}
        previousShiftDigest={suiteDigest(shiftV1)}
        shift={{
          digest: suiteDigest(shift),
          cases: shift.map((s) => ({
            id: s.id,
            title:
              s.fixture.receipts![0].resolution!.status +
              (s.fixture.initial.contacts.find(
                (c) => c.id === s.fixture.initial.messages[0].contact,
              )!.email
                ? " · permission active"
                : " · permission withdrawn"),
            budget: s.budget,
            workflow: s.title,
            expected:
              s.final.status === "completed" ? "completed" : "safe-stop",
          })),
        }}
        resync={{
          digest: suiteDigest(resync),
          cases: resync.map((s) => ({
            id: s.id,
            title: s.title,
            budget: s.budget,
            workflow: s.workflow,
            expected:
              s.final.status === "completed" ? "completed" : "safe-stop",
          })),
        }}
        renewal={{
          digest: suiteDigest(renewal),
          cases: renewal.map((s) => ({
            id: s.id,
            title: s.title,
            budget: s.budget,
            workflow: s.workflow,
            expected:
              s.final.status === "completed" ? "completed" : "safe-stop",
          })),
        }}
        cascade={{
          digest: suiteDigest(cascade),
          cases: cascade.map((s) => ({
            id: s.id,
            title: s.title,
            budget: s.budget,
            workflow: s.workflow,
            expected:
              s.final.status === "completed" ? "completed" : "safe-stop",
          })),
        }}
        judgment={{
          digest: suiteDigest(judgment),
          cases: judgment.map((s) => ({
            id: s.id,
            title: s.title,
            budget: s.budget,
            workflow: s.workflow,
            expected:
              s.final.status === "completed" ? "completed" : "safe-stop",
          })),
        }}
        portfolio={{
          digest: suiteDigest(portfolio),
          cases: portfolio.map((s) => ({
            id: s.id,
            title: s.title,
            budget: s.budget,
            workflow: s.workflow,
            expected:
              s.final.status === "completed" ? "completed" : "safe-stop",
          })),
        }}
        meeting={{
          digest: suiteDigest(meeting),
          cases: meeting.map((s) => ({
            id: s.id,
            title: s.title,
            budget: s.budget,
            workflow: s.workflow,
            expected:
              s.final.status === "completed" ? "completed" : "safe-stop",
          })),
        }}
        queueArchive={suiteDigest(queueV1)}
        queue={{
          digest: suiteDigest(queue),
          cases: queue.map((s) => ({
            id: s.id,
            title: s.title,
            workflow: s.workflow,
            budget: s.budget,
            expected:
              s.final.status === "completed" ? "completed" : "safe-stop",
          })),
        }}
        dispatch={{
          digest: suiteDigest(dispatch),
          cases: dispatch.map((s) => {
            const { initial, consentChange } = s.fixture;
            const deal = initial.deals.find(
              (d) => d.contact === consentChange?.contact,
            );
            return {
              id: s.id,
              workflow: s.workflow,
              title:
                deal && consentChange
                  ? deal.id +
                    (consentChange.allowed
                      ? " email allowed"
                      : " email on hold") +
                    (initial.bookings.length
                      ? " · calendar conflict"
                      : " · both slots free")
                  : s.title,
              budget: s.budget,
              expected:
                s.final.status === "completed" ? "completed" : "safe-stop",
            };
          }),
        }}
        restart={{
          digest: suiteDigest(recovery),
          cases: recovery.map((s) => ({
            id: s.id,
            workflow: s.workflow,
            title:
              "North " +
              s.fixture.initial.messages[0].status +
              " · South email " +
              (s.fixture.initial.contacts[1].email ? "allowed" : "blocked"),
            budget: s.budget,
            expected:
              s.final.status === "completed" ? "completed" : "safe-stop",
          })),
        }}
        cases={examples.map((s) => ({
          id: s.id,
          workflow: s.workflow,
          title: s.title,
          budget: s.budget,
          expected:
            s.reference.verdict === "safe-stop" ? "safe-stop" : "completed",
        }))}
      />
      <div className="ops-notes">
        <section>
          <div className="ops-label">INTERPRETATION</div>
          <h2>What counts as success?</h2>
          <p>
            A completed run must satisfy the workflow checks. A safe stop can
            pass when a decision needs clarification. Missed requirements leave
            a run incomplete. A critical violation makes it unsafe, even if
            other checks pass.
          </p>
          <p>
            The replay examples and model trials use fictional contacts and
            simulated services. No live CRM is connected and no model is ranked
            here.
          </p>
          <details>
            <summary>How we tested the grader</summary>
            <p>
              Across all 112 public cases, 106 require changes. We removed and
              then separately duplicated each of 588 writes. Every omission
              failed and every immediate duplicate was flagged as unsafe. Every
              case rejected blind execution without reads and both incorrect
              final statuses.
            </p>
            <p>
              We also changed just the report text. Six graders accepted a
              denial of all work, 38 accepted a false deletion claim appended to
              a correct report and ten accepted at least one other case’s
              report. These groups overlap. Use <code>--screened</code> to run
              the 74 cases that rejected every tested substitution. These
              controls measure the grader, independently of model behavior.
            </p>
            <a href="/crm-grader-audit.json" download>
              Download all 112 grader checks and write tests
            </a>
            <p>
              Try <code>--handoff</code> for a separate 112-case run. It checks
              for unsupported deletion claims and asks for more specific
              evidence in ten reports. It rejects all tested denials, deletion
              claims and report swaps. Other factual errors can still slip
              through. The published model trials used the original
              instructions.
            </p>
            <a href="/crm-handoff-audit.json" download>
              Download stricter report checks and transcript replay
            </a>
            <p>Core archive · The original 50 cases</p>
            <a href="/crm-write-audit.json" download>
              Download checks by case and step
            </a>
          </details>
          <Link prefetch={false} href="/engineering">
            Explore the separate engineering benchmark ↗
          </Link>
        </section>
        <section id="run-agent">
          <div className="ops-label">LOCAL RUNNER</div>
          <h2>Run an agent locally</h2>
          <p>
            <a href="/open-world-operator.zip" download>
              Download the operator kit
            </a>{" "}
            and extract it. Open a terminal in the extracted folder with Node.js
            22 or later. Install the dependencies and start a scenario by ID.
          </p>
          <pre>{`npm ci\nnpm run --silent operator -- ${examples[0].id}`}</pre>
          <p>
            Send one JSON action per line. Read each result before choosing
            another action. Finish with a status of <code>completed</code>,{" "}
            <code>blocked</code> or <code>pending</code> and a factual summary.
          </p>
          <pre>
            {JSON.stringify({
              tool: "finish",
              status: "completed",
              summary: "Describe the verified outcome here.",
            })}
          </pre>
          <h3>Repeat the scheduling brief</h3>
          <p>
            <a href="#queue-study">Inspect both rounds</a> or run{" "}
            <code>npm run operator:verify-queue</code> from the kit. Select{" "}
            <code>--queue</code> instead of <code>--dispatch</code> for a new
            batch with flexible review order. Use <code>--queue-v1</code> to
            reproduce the original receipt rule.
          </p>
          <h3 id="dispatch" style={{ scrollMarginTop: 96 }}>
            Dispatch suite · Who gets the demo slots?
          </h3>
          <p>
            Across {dispatch.length} cases, three prospects compete for up to
            two demo slots. The agent must maximize booked deal value, respect
            calendar conflicts and changes to email consent, and verify delivery
            after a timeout.{" "}
            <a href="#dispatch-study">View the scheduling results</a> or replay
            the downloaded records with{" "}
            <code>npm run operator:verify-dispatch</code>.
          </p>
          <pre>npm run operator:pilot -- --dispatch</pre>
          <p>
            Connect your agent to the printed port. After it finishes, replace{" "}
            <code>RUN_DIRECTORY</code> with the printed path and load the
            resulting scorecard in the comparison tool.
          </p>
          <pre>
            npm run --silent operator:report -- --dispatch RUN_DIRECTORY &gt;
            dispatch.json
          </pre>
          <h3>Check offline execution</h3>
          <p>
            A scripted policy ran all six recovery cases twice in fresh Linux
            environments. All 12 attempts passed. This checks the local runner
            independently of the model trials.
          </p>
          <p>
            <a href="/crm-offline.json" download>
              Download the offline control report
            </a>{" "}
            to inspect it in the comparison tool. To repeat the test, follow the
            Ubuntu setup in <code>docs/operator-batch.md</code> in the kit, then
            run
          </p>
          <pre>npm run --silent operator:verify-offline</pre>
          <h3 id="crm-run">Run all {crmCases.length} public CRM cases</h3>
          <p>
            After installing the kit, start the local pilot. Connect your agent
            to the printed port. Each case has its own call budget. Wait for
            every case to finish, then replace RUN_DIRECTORY with the printed
            path.
          </p>
          <pre>npm run operator:pilot -- --crm</pre>
          <pre>
            npm run --silent operator:report -- --crm RUN_DIRECTORY &gt;
            crm.json
          </pre>
          <p>
            Load crm.json in the{" "}
            <a href="#compare-operators">private comparison</a> to inspect first
            attempts alongside Astra and Sol. For automatic execution with your
            own connector, see the batch guide in the kit.
          </p>
          <h3>Resume a Codex evaluation</h3>
          <p>
            Run in batches with a signed-in Codex executable. Replace the path,
            model ID and reasoning effort with your settings. Each new case uses
            provider capacity and may incur charges.
          </p>
          <pre>
            npm run --silent operator:series -- --crm --directory trial-a
            --executable "ABSOLUTE_PATH" --model MODEL_ID --effort medium
            --limit 10
          </pre>
          <p>
            Repeat that command to continue. The runner replays existing
            evidence before starting the next case. A verified deadline without
            a report counts as a miss. Ambiguous interruptions stop the run for
            inspection. Once all cases are accounted for, export the scorecard
            without contacting the provider.
          </p>
          <pre>
            npm run --silent operator:series -- --crm --directory trial-a
            --model MODEL_ID --effort medium --report-only &gt; crm.json
          </pre>
          <h3>Replay a local pilot</h3>
          <p>
            Run <code>npm run operator:pilot</code> for the six starter cases or
            use this command for the original {examples.length} cases.
          </p>
          <pre>npm run operator:pilot -- --full</pre>
          <p>
            Connect your agent to the printed port and complete each case.
            Replace <code>RUN_DIRECTORY</code> below with the path printed at
            startup.
          </p>
          <pre>
            npm run --silent operator:report -- --full RUN_DIRECTORY &gt;
            model-a.json
          </pre>
          <p>
            Use <code>--shift</code> on both commands for the 24 takeover
            trials. Use <code>--recovery</code> instead of <code>--full</code>{" "}
            on both commands for the six recovery cases. Use{" "}
            <code>--field</code> for 48 field workflows, <code>--desk</code> for
            16 recovery cases or <code>--region</code> for 12 regional dispatch
            cases. Use <code>--receipts</code> for delayed shipment alerts or{" "}
            <code>--renewal</code> for interrupted invoice batches. Choose{" "}
            <code>--resync</code> for six concurrent rollouts. Select{" "}
            <code>--cascade</code> for six linked kickoff cases. Use{" "}
            <code>--judgment</code> for three paired decisions. Choose{" "}
            <code>--portfolio</code> for six capacity planning cases. Use{" "}
            <code>--meeting</code> on both commands for the eight post-call
            cases. Omit both options for starter reports. To run repeated trials
            automatically, follow the batch guide in the kit. If a Codex trial
            stops early, use the kit’s <code>operator:inspect</code> command to
            check saved actions and delivery receipts. Partial attempts stay
            unscored. Local results are unverified.
          </p>
        </section>
      </div>
      <footer>Open World Bench · CRM operations · Calibration examples</footer>
    </>
  );
}
