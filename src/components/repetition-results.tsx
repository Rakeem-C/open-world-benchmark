import type { Repeats } from "../operations/dispatch-repeats";
const money = (amount: number | null) =>
  amount === null ? "Unverified" : "$" + amount.toLocaleString("en-US");
export function RepetitionResults({ models }: { models: Repeats }) {
  const names = ["Astra", "Sol"];
  return (
    <section
      id="dispatch-repeats"
      aria-labelledby="dr-title"
      className="dr-repeat"
    >
      <div className="dr-text">
        <div className="fw-eyebrow">
          Dispatch follow-up <span>48 additional trials</span>
        </div>
        <h2 id="dr-title">Both models passed 24 of 24 follow-up runs</h2>
        <p>
          One relocation credit changed the best route. On the first attempt,
          Astra booked $5,150 in simulated margin and Sol booked $4,375. We then
          ran all 12 dispatch cases twice more on each model. Sol found the
          $5,150 route both times.
        </p>
        <a className="fw-inline" href="/workflows#FLD-08">
          Inspect the $775 difference <span aria-hidden="true">→</span>
        </a>
      </div>
      <div>
        <table aria-label="Dispatch repeat results">
          <thead>
            <tr>
              <th scope="col">Measure</th>
              {names.map((n) => (
                <th scope="col" key={n}>
                  {n}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[
              "First attempts",
              "Follow-up passes",
              "Passed all 3 times",
              "Both versions all 3 times",
            ].map((label, i) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                {models.map((m, j) => (
                  <td key={j}>
                    {
                      [
                        m.counts[0] + "/12",
                        m.followUp + "/24",
                        m.consistent + "/12",
                        m.pairs + "/6",
                      ][i]
                    }
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <details>
          <summary>Inspect all three rounds</summary>
          <p>
            Each entry shows booked margin and the strict result. A saved
            booking alone cannot earn a pass. Select a case to inspect its CRM
            calls.
          </p>
          <table aria-label="Margin and pass by round">
            <thead>
              <tr>
                <th scope="col">Case</th>
                {[1, 2, 3].map((n) => (
                  <th scope="col" key={n}>
                    Run {n}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {models[0].rows.map((c, i) =>
                models.map((m, j) => (
                  <tr key={c.id + j} className={j ? "" : "dr-start"}>
                    <th scope="row">
                      <a href={"/workflows#" + c.id}>{c.id}</a>
                      <small>{names[j]}</small>
                    </th>
                    {m.rows[i].attempts.map((r, k) => (
                      <td key={k} className={r.passed ? "" : "dr-miss"}>
                        {money(r.net)}
                        <small>{r.passed ? "Pass" : "Miss"}</small>
                      </td>
                    ))}
                  </tr>
                )),
              )}
            </tbody>
          </table>
          <a className="fw-inline" href="/crm-dispatch-rounds.csv" download>
            Download all three rounds ↓
          </a>
        </details>
      </div>
      <p className="dr-caveat">
        We selected this family after seeing the first scores. These are repeat
        attempts on the same cases. The 48-case field result above still uses
        only the first attempts.
      </p>
    </section>
  );
}
