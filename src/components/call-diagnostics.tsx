"use client";

import { useState } from "react";
import { useControlsReady } from "./use-controls-ready";
import type { callStudy } from "../operations/call-study";

type Results = ReturnType<typeof callStudy>;
export function CallDiagnostics({ results }: { results: Results }) {
  const ready = useControlsReady();
  const [current, select] = useState(0);
  const [original, clarified] = results;
  const rejected = original.reduce((n, m) => n + m.invalid, 0);
  const same = original.reduce((n, m) => n + m.same, 0);
  const total = results.flat().reduce((n, m) => n + m.passed, 0);
  return (
    <div className="field-probe" id="call-diagnostics">
      <div className="ops-label">Follow-up experiment · 96 fresh trials</div>
      <h3>Why did the simulator reject the handoff?</h3>
      <p>
        The request asked for a JSON object. The tool expected that object
        encoded as text inside <code>finish.summary</code>. The historical run
        discarded invalid inputs. We ran each shift again, recorded the error
        category, then compared it with a run that explicitly described the
        string field.
      </p>
      <table aria-label="Shift trials with rejected calls">
        <thead>
          <tr>
            <th scope="col">Trials with a rejection</th>
            <th scope="col">Original wording</th>
            <th scope="col">Clarified wording</th>
          </tr>
        </thead>
        <tbody>
          {original.map((m, i) => (
            <tr key={m.identity.model}>
              <th scope="row">{i === 0 ? "Astra" : "Sol"}</th>
              <td>{m.affected}/24</td>
              <td>
                <b>{clarified[i].affected}/24</b>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        All {rejected} rejections in the original-wording rerun were nested
        objects. In {same} of those calls the status and report contents matched
        the accepted handoff exactly. The parser, budget and grader stayed
        fixed. {total} of 96 attempts passed.
      </p>
      <details>
        <summary>Inspect a shift and the wording change</summary>
        <p>
          The original field asked the model to describe outcomes and decisions.
          The revised field says{" "}
          <em>
            “If the request asks for a JSON object, serialize it as text in
            summary. Do not pass a nested object.”
          </em>
        </p>
        <label>
          Shift case{" "}
          <select
            disabled={!ready}
            value={current}
            onChange={(e) => select(Number(e.target.value))}
          >
            {original[0].cases.map((c, i) => (
              <option value={i} key={c.id}>
                {c.id}
              </option>
            ))}
          </select>
        </label>
        <div aria-live="polite">
          {original.map((m, i) => {
            const a = m.cases[current],
              b = clarified[i].cases[current];
            const reason = a.rejections[0];
            return (
              <p key={a.id + i}>
                <b>{i === 0 ? "Astra" : "Sol"}</b> · {a.id}
                <br />
                {reason
                  ? "The original wording led to a nested report at call " +
                    reason.step +
                    ". " +
                    (reason.equivalentToFinal
                      ? "Its contents matched the accepted report."
                      : "Its contents differed.")
                  : "No rejected calls with the original wording."}{" "}
                {b.rejections.length === 0
                  ? "No rejected calls with the clarification."
                  : "The clarification still produced a rejection."}{" "}
                {a.steps} and {b.steps} chargeable calls, respectively.
              </p>
            );
          })}
        </div>
        <small>
          Each setting used 24 separate sessions per model at medium effort. We
          can replay CRM actions and grades. The category and content match were
          captured live before the rejected text was discarded. The original 48
          historical grades are unchanged.
        </small>
      </details>
      <a href="/crm-shift-diagnostics.json" download>
        Download the 96 diagnostic trials
      </a>
    </div>
  );
}
