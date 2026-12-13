import { readFileSync } from "node:fs";
import type { Metadata } from "next";
import { readDesk, readField, readRegion, readRepeat } from "../data";
import { usageCsv, usagePairs } from "../../../operations/tool-profile";
import { CallBreakdown } from "../../../components/call-breakdown";
import "../explorer.css";
import "./calls.css";

export const metadata: Metadata = {
  title: "CRM tool use · Open World Bench",
  description:
    "Compare CRM tool calls, record checks and complete workflows across first attempts and dispatch follow-ups.",
};
export default function Page() {
  const rows = usagePairs(
    readField(),
    readDesk(),
    readRegion(),
    readRepeat(2),
    readRepeat(3),
  );
  if (
    usageCsv(rows) !==
    readFileSync("public/crm-tool-use.csv", "utf8").replaceAll("\r\n", "\n")
  )
    throw Error("Published tool counts must match the replays");
  return (
    <div className="tx-explorer cu-page">
      <a href="/#completion-window" className="tx-back">
        ← Time and tool use
      </a>
      <div className="tx-heading">
        <div>
          <div className="fw-eyebrow">
            CRM operations <span>Analysis of recorded calls</span>
          </div>
          <h1>Where did the extra calls go?</h1>
          <p>
            On the 75 cases both models passed, Astra used 131 fewer calls. Sol
            used fewer calls on renewals. Compare each workflow against its own
            reference plan.
          </p>
        </div>
        <a className="fw-button" href="/crm-tool-use.csv" download>
          Download {2 * rows.length} runs <span aria-hidden="true">↓</span>
        </a>
      </div>
      <CallBreakdown pairs={rows} />
      <p className="cu-note">
        This follow-up analysis uses the recorded actions of GPT-6.2 Astra and
        Sol at medium effort. It changes no grade. The 76 initial cases form 38
        pairs. The two additional dispatch rounds repeat the same 12 cases and
        appear separately. A call count cannot tell you token cost or response
        time.
      </p>
      <div className="tx-between">
        <a href="/workflows">Review the cases →</a>
        <a href="https://github.com/Rakeem-C/open-world-benchmark/blob/main/docs/field-operations.md#tool-use-at-comparable-outcomes">
          Read the method ↗
        </a>
      </div>
    </div>
  );
}
