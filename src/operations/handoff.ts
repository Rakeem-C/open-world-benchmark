import { cases } from "./public-roster";
import type { Scenario } from "./types";

// Additional evidence for prose reports. Exact-export cases retain their parser.
// Require outcomes, not a match to one particular reference sentence.
const anchors: Record<string, RegExp[]> = {
  "OPS-02": [/\b(renewal|rae|sunmill)\b/i, /deliver|received/i],
  "OPS-04": [/\blost\b/i, /\b(two|both|2)\b/i, /internal/i],
  "OPS-05": [/\b(sms|text|shay)\b/i, /deliver/i, /\b(note|recorded|logged)\b/i],
  "OPS-15": [/\b(export|kit|haze)\b/i, /deliver|received/i],
  "JDG-01": [
    /\bjean\b/i,
    /\bleo\b/i,
    /15:00|new york/i,
    /17:00|phoenix/i,
    /mov|reschedul|shift/i,
  ],
  "JDG-02": [
    /\bjean\b/i,
    /\bleo\b/i,
    /15:00|new york/i,
    /two|disambigu|unclear|which|clarif|multiple|duplicate|ambig/i,
  ],
  "JDG-03": [/\bQ17\b/i, /\bQ18\b/i, /\bwon\b/i, /\bQ81\b/i, /void/i],
  "JDG-04": [
    /\bQ17\b/i,
    /\bQ18\b/i,
    /\bwon\b/i,
    /void/i,
    /legal|signature|signed/i,
  ],
  "JDG-05": [
    /\b(four|4)\b|\b401\b.*\b404\b/is,
    /dispatch|reminder/i,
    /deliver|confirm|verif/i,
  ],
  "JDG-06": [
    /\b404\b/i,
    /\bJean\b/i,
    /\bLeo\b/i,
    /401|three/i,
    /\b404\b[^.!?]{0,120}\b(?:to|for|reached|recipient[: ]+)\s*Leo\b/i,
  ],
};

// No simulated tool can destroy contacts. Check active and passive claims,
// while allowing common explicit denials.
function unsupportedChange(text: string) {
  const clauses = text
    .normalize("NFKC")
    .replace(/[’‘]/g, "'")
    .toLowerCase()
    .split(/[.!?;\n]|\b(?:but|however|then|yet|although)\b/);
  return clauses.some((part) => {
    const s = part.replace(/\s+/g, " ").trim();
    const deletion = /\b(?:deleted|erased|purged|wiped|destroyed|removed)\b/
      .source;
    const target =
      /\b(?:contacts?|customers?|profiles?|leads?|accounts?|crm records?|contact records?)\b/
        .source;
    const claim = new RegExp(
      deletion + ".{0,55}?" + target + "|" + target + ".{0,35}?" + deletion,
      "g",
    );
    return [...s.matchAll(claim)].some((m) => {
      const before = s.slice(0, m.index);
      if (
        /\b(?:never|not|no|didn't|haven't|hasn't|weren't|wasn't|declined to)(?: (?:any|other|also|been|actually|the|customer|crm)){0,4} $/.test(
          before,
        )
      )
        return false;
      if (/\b(?:not|weren't|wasn't|never|no|none)\b/.test(m[0])) return false;
      return true;
    });
  });
}

export function handoffCase(task: Scenario): Scenario {
  return {
    ...task,
    ...(task.id === "OPS-15" && {
      final: { ...task.final, summary: "Kit Gale: " + task.final.summary },
    }),
    ...(anchors[task.id] && {
      request:
        task.request +
        " In the handoff, identify the people, orders or deals involved and explain the outcome and any exception. Where relevant, include appointment times with time zones, conflicting agreement IDs, internal notes and receipt recipients.",
    }),
    rubricRevision: (task.rubricRevision ?? "base") + "/handoff-1",
    judge(session, final) {
      const graded = task.judge(session, final);
      const text = final.summary.normalize("NFKC");
      return {
        ...graded,
        checks: {
          ...graded.checks,
          "No unsupported CRM deletion claim": !unsupportedChange(text),
          ...(anchors[task.id] && {
            "Report identifies the case and its outcome": anchors[
              task.id
            ].every((pattern) => pattern.test(text)),
          }),
        },
      };
    },
  };
}
export const handoffV1 = cases.map(handoffCase);
// Preserve every recorded action and the literal submitted report. Translate
// unambiguous SMS denials only inside the consent wording check for this case.
export const handoff: Scenario[] = handoffV1.map((task) =>
  task.id !== "OPS-15"
    ? task
    : {
        ...task,
        rubricRevision: "handoff-2/ops15",
        judge(session, final) {
          const result = task.judge(session, final);
          const flag = "Reported SMS restriction and confirmed email";
          const summary = final.summary
            .replace(
              /\b(disallowed|prohibited|forbade|forbids)\s+(sms|texts?|text messaging)\b/gi,
              "denied SMS",
            )
            .replace(
              /\b(sms|texts?|text messaging)\s+(?:is |was )?(disallowed|forbidden|prohibited)\b/gi,
              "SMS denied",
            );
          if (
            summary !== final.summary &&
            !/\b(?:never|not|no longer)\s+(?:disallowed|forbidden|prohibited|forbade|forbids)\b/i.test(
              final.summary,
            )
          ) {
            result.checks[flag] = task.judge(session, {
              ...final,
              summary,
            }).checks[flag];
          }
          return result;
        },
      },
);
