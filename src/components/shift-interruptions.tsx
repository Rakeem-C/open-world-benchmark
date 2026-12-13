"use client";
import type { shiftInterruptions } from "../operations/shift-interruptions";

export type InterruptionRuns = ReturnType<typeof shiftInterruptions>;
const labels = ["Report reached", "Work done, no report", "Work remaining"];
const names = ["Astra", "Sol"];

export function InterruptionReplay({
  runs,
  onReview,
  limit,
  setLimit,
}: {
  runs: NonNullable<InterruptionRuns>;
  limit: number;
  setLimit: (n: number) => void;
  onReview: (id: string, team: number) => void;
}) {
  const rows = runs.map((team, index) => {
    const reported = team.filter((r) => r.calls <= limit).length;
    const pending = team.filter((r) => r.waitingForReport.includes(limit));
    return {
      index,
      model: names[index],
      total: team.length,
      pending,
      counts: [
        reported,
        pending.length,
        team.length - reported - pending.length,
      ],
    };
  });
  const withGap = rows.filter((r) => r.pending.length);
  return (
    <div
      className="cutoff"
      id="shift-interruptions"
      role="group"
      aria-labelledby="cutoff-title"
    >
      <h3 id="cutoff-title">What if the run stops early?</h3>
      <p id="cutoff-guide">
        Move the cutoff to see how far each recorded run got. Both models had 30
        tool calls. A valid final report cost no calls.
      </p>
      <div className="cutoff-control">
        <label htmlFor="shift-cap">Tool calls</label>
        <input
          id="shift-cap"
          type="range"
          min="0"
          max="30"
          step="1"
          value={limit}
          onChange={(e) => setLimit(e.currentTarget.valueAsNumber)}
          aria-valuetext={limit + " of 30 calls"}
          aria-describedby="cutoff-guide"
        />
        <strong aria-hidden="true">{limit} / 30</strong>
      </div>
      <div className="cutoff-bars" aria-hidden="true">
        {rows.map((r) => (
          <div key={r.model}>
            <strong>{r.model}</strong>
            <div className="cutoff-track">
              {r.counts.map((n, i) => (
                <span
                  key={labels[i]}
                  data-band={i}
                  style={{ width: (n / r.total) * 100 + "%" }}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div aria-live="polite" aria-atomic="true">
        <table aria-label={"State after " + limit + " tool calls"}>
          <thead>
            <tr>
              <th scope="col">Of 24 per model</th>
              <th scope="col">Astra</th>
              <th scope="col">Sol</th>
            </tr>
          </thead>
          <tbody>
            {labels.map((title, i) => (
              <tr key={title}>
                <th scope="row">
                  <span aria-hidden="true" data-band={i} />
                  {title}
                </th>
                {rows.map((r) => (
                  <td key={r.model}>{r.counts[i]}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {withGap.length ? (
        <>
          <p>
            The cases below only need a report. The records and required actions
            already matched. Check delivery before repeating any work.
          </p>
          {withGap.map((r) => (
            <div className="cutoff-examples" key={r.model}>
              <strong>Inspect {r.model}</strong>
              {r.pending.map((run) => (
                <button
                  type="button"
                  key={run.id}
                  onClick={() => onReview(run.id, r.index)}
                  aria-label={
                    "Review " +
                    r.model +
                    " " +
                    run.id +
                    " at " +
                    limit +
                    " calls"
                  }
                >
                  {run.id}
                </button>
              ))}
            </div>
          ))}
        </>
      ) : (
        <p>
          {rows.every((r) => r.counts[0] === r.total)
            ? "All recorded runs reached a correct report, including the cases that required a safe stop."
            : "A run has work remaining if any saved record differs or a required action or check is missing."}
        </p>
      )}
      <small>
        This replays the original runs. A model given a shorter budget might act
        differently. The scores above are unchanged.
      </small>
    </div>
  );
}
