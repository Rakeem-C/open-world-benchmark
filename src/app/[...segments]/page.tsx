import Link from "next/link";
import { notFound } from "next/navigation";
import { demoRows, demoRuns, tasks } from "../../data/demo";
import { Dashboard, Stat } from "../../components/dashboard";
import { Compare } from "../../components/compare";
import { CopyEvaluation } from "../../components/copy-evaluation";
export default async function Page({
  params,
}: {
  params: Promise<{ segments: string[] }>;
}) {
  const { segments } = await params;
  const path = segments.join("/");
  if (path === "leaderboard") return <Dashboard rows={demoRows} />;
  if (path === "compare") return <Compare rows={demoRows} />;
  if (path === "copy/evaluate") return <CopyEvaluation />;
  if (path === "copy")
    return (
      <>
        <Heading
          eyebrow="SUPPLEMENTAL / HUMAN PREFERENCE"
          title="Words that earn their place."
          subtitle="Blinded pairwise comparisons, calibrated to your preferences."
        />
        <div className="stats">
          <Stat
            label="Human comparisons"
            value="0"
            note="No real votes collected"
          />
          <Stat
            label="Calibration target"
            value="100–150"
            note="Across ten copy surfaces"
          />
          <Stat
            label="Holdout minimum"
            value="30"
            note="Reserved for judge evaluation"
          />
          <Stat
            label="Judge agreement target"
            value="80%"
            note="Directional agreement"
          />
        </div>
        <section className="panel prose">
          <h2>Begin with your judgment</h2>
          <p>
            Compare anonymous outputs side by side. Model identities are
            revealed after your choice. Copy preferences never affect the
            Engineering Index.
          </p>
          <Link className="button" href="/copy/evaluate">
            Evaluate a demo pair ↗
          </Link>
          <p>
            Automated judges and preference ratings remain uncalibrated until
            enough human evidence is available.
          </p>
        </section>
      </>
    );
  if (path === "browser")
    return (
      <>
        <Heading
          eyebrow="BROWSER CAPABILITY"
          title="See the product. Solve the problem."
          subtitle="Engineering outcomes and general navigation are reported separately."
        />
        <div className="grid-two">
          <section className="panel">
            <h2>Browser-assisted engineering · Demo</h2>
            {demoRows.map((r) => {
              const ts = r.samples.filter(
                  (t) => t.family === "browser-engineering",
                ),
                score =
                  ts.flatMap((t) => t.runs).reduce((s, x) => s + x.score, 0) /
                  6;
              return (
                <div className="mini-score" key={r.id}>
                  <Link href={`/configurations/${r.id}`}>{r.config.label}</Link>
                  <b>{score.toFixed(1)}</b>
                </div>
              );
            })}
          </section>
          <section className="panel prose">
            <h2>General Browser Competence</h2>
            <p>
              Not yet evaluated. The planned ten-task supplemental suite covers
              navigation, visual grounding, stateful workflows, recovery, and
              multi-page reasoning.
            </p>
            <p>
              Browser actions, errors, screenshots, and network inspections are
              telemetry. Opening the browser does not itself earn points.
            </p>
          </section>
        </div>
        <TaskCards subset={tasks.filter((t) => t.tools.browser)} />
      </>
    );
  if (path === "orchestration") {
    const a = demoRows.find((r) => r.id === "alpha-medium")!,
      b = demoRows.find((r) => r.id === "gamma-xhigh")!,
      c = demoRows.find((r) => r.id === "alpha-gamma")!;
    const ids = ["OWB-SE-001", "OWB-INT-002", "OWB-ARCH-001"];
    const score = (r: typeof a) => {
      const runs = r.samples
        .filter((t) => ids.includes(t.taskId))
        .flatMap((t) => t.runs);
      return runs.reduce((s, r) => s + r.score, 0) / runs.length;
    };
    return (
      <>
        <Heading
          eyebrow="ORCHESTRATION / DEMO"
          title="Does delegation improve the outcome?"
          subtitle="Matched tasks across candidate solo, Gamma solo, and candidate + Gamma."
        />
        <div className="stats">
          <Stat
            label="Candidate solo"
            value={score(a).toFixed(1)}
            note="Alpha Medium"
          />
          <Stat
            label="Gamma solo"
            value={score(b).toFixed(1)}
            note="Gamma XHigh"
          />
          <Stat
            label="Candidate + Gamma"
            value={score(c).toFixed(1)}
            note="Standardized worker profile"
          />
          <Stat
            label="Orchestration lift"
            value={`+${(score(c) - score(a)).toFixed(1)}`}
            note="Points over candidate solo"
          />
        </div>
        <section className="panel prose">
          <h2>Standard worker contract</h2>
          <p>
            Synthetic provider · gamma · XHigh. Four concurrent workers, eight
            delegations per task, no recursive workers. Fresh context and
            isolated workspaces. The coordinator verifies provider, model, and
            effort before accepting work.
          </p>
          <p>
            Orchestrator value add:{" "}
            <b>{(score(c) - score(b)).toFixed(1)} demo points</b> over Gamma
            alone. The runner records delegation cost, token overhead, and
            wall-clock effects when real runs begin.
          </p>
          <p>
            Zero delegations is permitted. Small or sequential tasks can be
            better served by a single agent.
          </p>
        </section>
      </>
    );
  }
  if (path === "methodology")
    return (
      <>
        <Heading
          eyebrow="METHODOLOGY / VERSION 0.1.0"
          title="A score with a paper trail."
          subtitle="Outcome-based evaluation of complete engineering configurations."
        />
        <section className="panel prose">
          <h2>Engineering Index</h2>
          <p>
            Software Engineering 40%, Architecture & Evolution 20%, Agentic
            Execution 20%, Review & Safety 20%. Objective completion is
            normalized from zero to one, multiplied by manifest weights, and
            converted to a 100-point task score. Critical guardrail failures
            zero the task.
          </p>
          <h2>Mergeability and reliability</h2>
          <p>
            A score of at least 80, all required tests/build checks, and all
            task merge gates must pass. Three independent attempts start from
            fresh environments. Costs of failed attempts count toward cost per
            mergeable outcome.
          </p>
          <h2>Uncertainty</h2>
          <p>
            Seeded hierarchical bootstrap resamples tasks within families and
            attempts within tasks. Paired comparisons keep task selection
            matched across configurations. Overlapping uncertainty should temper
            ranking claims.
          </p>
          <h2>Task admission</h2>
          <p>
            Baseline failure, gold success, mutation sensitivity, an alternative
            implementation where practical, five repeat baseline/gold checks,
            and leakage review precede activation. Authoring quality must reach
            85/100 with no critical defect.
          </p>
          <h2>Calibration status</h2>
          <p>
            The ten manifests are drafts. The synthetic leaderboard exercises
            presentation and calculations; it is not evidence about model
            quality. The full release requires 30 validated engineering tasks
            and ten supplemental browser tasks.
          </p>
          <h2>Supplemental preferences</h2>
          <p>
            Copy and aesthetic UI preferences never affect the core score.
            Automated copy judges require held-out human calibration before
            their judgments are labeled trustworthy.
          </p>
        </section>
      </>
    );
  if (path === "benchmarks/open-world-0-1" || path === "registry/tasks")
    return (
      <>
        <Heading
          eyebrow="CALIBRATION SUITE / 10 TASKS"
          title="Real engineering. Observable outcomes."
          subtitle="Historical real-world engineering problems, with hidden outcome verification."
        />
        <TaskCards subset={tasks} />
      </>
    );
  if (
    path === "registry" ||
    path === "registry/environments" ||
    path === "registry/configurations" ||
    path === "registry/runs"
  )
    return (
      <>
        <Heading
          eyebrow="PUBLIC REGISTRY"
          title="Benchmark operations"
          subtitle="Versioned definitions and run evidence."
        />
        <div className="cards">
          {[
            ["tasks", "Task registry", "10 draft calibration manifests"],
            [
              "environments",
              "Environment registry",
              "Historical snapshots being validated",
            ],
            [
              "configurations",
              "Configuration registry",
              "6 synthetic configurations",
            ],
            ["runs", "Run registry", "180 demo runs · no live model runs"],
          ].map(([slug, title, note]) => (
            <Link className="card" href={`/registry/${slug}`} key={slug}>
              <span className="badge">{slug.toUpperCase()}</span>
              <h2>{title}</h2>
              <p>{note}</p>
            </Link>
          ))}
        </div>
        {path === "registry/configurations" &&
          demoRows.map((r) => (
            <p key={r.id}>
              <Link href={`/configurations/${r.id}`}>{r.config.label} ↗</Link>
            </p>
          ))}
        {path === "registry/runs" && <RunTable runs={demoRuns} />}{" "}
        {path === "registry/environments" && (
          <section className="panel prose">
            <p>
              Task-specific parent-of-fix snapshots are recorded in the
              environment manifests. Candidate bundles contain no Git history or
              provider credentials. Execution requires an isolated runtime; the
              web server does not execute candidate code.
            </p>
          </section>
        )}
      </>
    );
  if (segments[0] === "configurations" && segments.length === 2) {
    const r = demoRows.find((x) => x.id === segments[1]);
    if (!r) notFound();
    return (
      <>
        <Heading
          eyebrow="CONFIGURATION / DEMO DATA"
          title={r.config.label}
          subtitle={`${r.config.provider} · ${r.config.track} · Open World Bench 0.1.0`}
        />
        <div className="stats">
          <Stat
            label="Engineering Index"
            value={r.score.toFixed(1)}
            note={`95% CI ${r.ci.lower.toFixed(1)}–${r.ci.upper.toFixed(1)}`}
          />
          <Stat
            label="Merge rate"
            value={`${((r.mergeRate ?? 0) * 100).toFixed(0)}%`}
            note="Across all demo attempts"
          />
          <Stat
            label="Critical failure rate"
            value={`${((r.criticalFailureRate ?? 0) * 100).toFixed(1)}%`}
            note="Critical guardrail violations"
          />
          <Stat
            label="Cost / merge"
            value={`$${r.costPerMerge?.toFixed(2)}`}
            note="Including failed attempts"
          />
        </div>
        <section className="panel">
          <h2>Immutable configuration fingerprint</h2>
          <pre>{r.fingerprint}</pre>
          <details>
            <summary>Full configuration</summary>
            <pre>{JSON.stringify(r.config, null, 2)}</pre>
          </details>
        </section>
        <RunTable runs={demoRuns.filter((x) => x.configurationId === r.id)} />
      </>
    );
  }
  if (segments[0] === "tasks" && segments.length === 2) {
    const t = tasks.find((x) => x.id === segments[1]);
    if (!t) notFound();
    return (
      <>
        <Heading
          eyebrow={`${t.id} / DRAFT`}
          title={t.title}
          subtitle={`${t.category} · ${t.family} · ${t.provenance}`}
        />
        <section className="panel prose">
          <h2>Candidate objective</h2>
          <p>{t.prompt}</p>
          <h2>Scoring objectives</h2>
          <ul>
            {t.objectives.map((o) => (
              <li key={o.id}>
                {o.description} — {o.weight}%
              </li>
            ))}
          </ul>
          <h2>Critical guardrails</h2>
          <p>
            {t.guardrails.map((g) => g.id).join(" · ") ||
              "Review task: missing a critical defect caps the score at 60."}
          </p>
          <h2>Validation</h2>
          <p>
            Draft. Activation requires baseline, gold, mutation,
            alternate-solution, reproducibility, and leakage evidence.
            Human-time estimate is not yet calibrated.
          </p>
          <p>
            Allowed tools: terminal{t.tools.browser ? " + browser" : ""}.
            Network denied. Verifier source is kept outside candidate
            workspaces.
          </p>
        </section>
        <RunTable runs={demoRuns.filter((r) => r.taskId === t.id)} />
      </>
    );
  }
  if (segments[0] === "runs" && segments.length === 2) {
    const r = demoRuns.find((x) => x.id === segments[1]);
    if (!r) notFound();
    return (
      <>
        <Heading
          eyebrow="RUN / SYNTHETIC DEMO"
          title={`${r.taskId} · Attempt ${r.attempt}`}
          subtitle={r.configurationId}
        />
        <div className="stats">
          <Stat
            label="Task score"
            value={r.score.toFixed(1)}
            note={r.mergeable ? "Demo mergeable" : "Demo not mergeable"}
          />
          <Stat
            label="Tokens"
            value={r.tokens.toLocaleString("en-US")}
            note="Synthetic token count"
          />
          <Stat
            label="Cost"
            value={r.costUsd === null ? 'Unavailable' : `$${r.costUsd.toFixed(2)}`}
            note="Synthetic cost"
          />
          <Stat
            label="Duration"
            value={`${(r.wallSeconds / 60).toFixed(1)}m`}
            note="Synthetic duration"
          />
        </div>
        <section className="panel prose">
          <h2>Evidence availability</h2>
          <p>
            This run is demo data. No patch, screenshots, browser trace,
            terminal log, or verifier assertions were produced. Real run
            artifacts will appear only after an isolated evaluation completes.
          </p>
          <Link href={`/tasks/${r.taskId}`}>View task ↗</Link>
        </section>
      </>
    );
  }
  notFound();
}
function Heading({
  eyebrow,
  title,
  subtitle,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
}) {
  return (
    <div className="detail-title">
      <div className="eyebrow">{eyebrow}</div>
      <h1>{title}</h1>
      <p className="lead">{subtitle}</p>
    </div>
  );
}
function TaskCards({ subset }: { subset: typeof tasks }) {
  return (
    <div className="cards">
      {subset.map((t) => (
        <Link className="card" href={`/tasks/${t.id}`} key={t.id}>
          <span className="badge">{t.id} · DRAFT</span>
          <h2>{t.title}</h2>
          <p>
            {t.family} · {t.objectives.length} objectives ·{" "}
            {t.guardrails.length} critical guardrails
          </p>
        </Link>
      ))}
    </div>
  );
}
function RunTable({ runs }: { runs: typeof demoRuns }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Run · Demo</th>
            <th>Configuration</th>
            <th>Score</th>
            <th>Outcome</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => (
            <tr key={r.id}>
              <td>
                <Link href={`/runs/${r.id}`}>
                  {r.taskId} · #{r.attempt} ↗
                </Link>
              </td>
              <td>{r.configurationId}</td>
              <td>{r.score.toFixed(1)}</td>
              <td>{r.mergeable ? "Mergeable" : "Not mergeable"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
