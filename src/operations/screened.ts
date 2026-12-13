import { cases } from "./public-roster";
import { suiteDigest } from "./evaluate";
import audit from "../../public/crm-grader-audit.json";
const coverage = new Map(audit.rows.map((row) => [row.id, row]));
if (
  coverage.size !== cases.length ||
  audit.rows.length !== cases.length ||
  suiteDigest(cases) !== audit.writes.suiteDigest
)
  throw Error("Stale CRM grader audit");
export function coverageFor(id: string) {
  const row = coverage.get(id);
  if (
    !row ||
    row.peerCount < 1 ||
    row.screened !==
      (!row.acceptsDenial && !row.acceptsExtra && !row.acceptedPeers.length)
  )
    throw Error("Invalid CRM grading evidence " + id);
  return row;
}
export const screened = cases.filter((c) => coverageFor(c.id).screened);
