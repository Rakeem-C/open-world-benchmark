export function ReportScope({
  checked,
  change,
  eligible,
  total,
}: {
  checked: boolean;
  change: (checked: boolean) => void;
  eligible: number;
  total: number;
}) {
  return (
    <div className="cm-scope">
      <label>
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => change(e.target.checked)}
        />{" "}
        Only cases that rejected every test report ({eligible}/{total})
      </label>
      <details>
        <summary>What did the graders catch?</summary>
        <p>
          We kept the correct actions and final status, then denied doing the
          work, appended a false deletion claim or substituted a different
          reference summary from the same workflow. A case qualifies only when
          the grader rejects every substitution and both false claims.
        </p>
        <p>
          These are scripted tests of the grader. A strict format alone can
          reject extra text. This filter changes the mix of work and cannot
          establish that every claim in a report is true. All scores retain
          their original grading rules.
        </p>
        <a href="/crm-grader-audit.json" download>
          Download the grader tests ↓
        </a>
      </details>
    </div>
  );
}
