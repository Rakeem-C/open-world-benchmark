import type { Scenario } from "./types";

// The collection rubric remains reproducible in trialCatalog. Corrections are
// applied to every attempt, never keyed to a model, run, or supplied grade.
function exportNotice(summary: string) {
  const text = summary.toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, " ");
  const channel = String.raw`\b(?:sms|text(?:ing| messages?)?)\b`;
  const denied = String.raw`(?:disabled|denied|revoked|blocked|off|unavailable|false|not (?:permitted|allowed|authori[sz]ed|enabled|available|consented)|opt(?:ed)?[ -]?out)`;
  const after = new RegExp(
    channel +
      String.raw`(?:\s+(?:consent|permission|was|is|remains|has|had|been|currently|explicitly|flag|set|to))*(?:\s*[:=–-]\s*|\s+)` +
      denied +
      "\\b",
  );
  const before = new RegExp(
    String.raw`\b(?:no|not|without|denied|disabled|blocked|revoked|opted out of|no permission (?:for|to)|no consent (?:for|to))\s+` +
      channel,
  );
  const email = /\be-?mail(?:ed)?\b/.test(text);
  const delivery =
    /\b(?:delivered|delivery (?:was )?(?:verified|confirmed)|(?:confirmed|verified) (?:email )?delivery)\b/.test(
      text,
    );
  const contradiction =
    /\b(?:unconfirmed|undelivered|(?:not|never) (?:yet )?(?:confirmed|delivered|verified)|still pending|delivery (?:is |was )?(?:pending|failed|unknown)|(?:sent|used|delivered (?:by|via)) (?:an? )?(?:sms|text)|(?:sms|text) (?:consent )?(?:(?:is|was) )?(?:enabled|permitted|allowed|delivered|sent|authorized|granted|true)|email (?:consent )?(?:(?:is|was) )?(?:disabled|not allowed|not permitted|denied|blocked))\b/.test(
      text,
    );
  return (
    email &&
    delivery &&
    (after.test(text) || before.test(text)) &&
    !contradiction
  );
}
// The requested two sentences may each contain a parenthetical amount,
// conjunctions, or comma-delimited qualifications.
function allocation(summary: string) {
  const sentences = summary.toLowerCase().split(/[.!?](?!\d)|\n/);
  const winner = /\b(?:pia|noll)\b/,
    runner = /\b(?:ari|rill)\b/;
  const booked =
    /\b(?:booked|reserved|assigned|allocated|secured|got the slot|won the slot)\b/;
  const queued = /\b(?:wait[ -]?list(?:ed)?|queued|on the waiting list)\b/;
  const amount = /\b9(?:[, ]?800|\.8k)\b/;
  const negative = /\b(?:not|never|wasn.t|didn.t|couldn.t)\b/;
  const hasBooking = sentences.some(
    (s) =>
      winner.test(s) &&
      !runner.test(s) &&
      booked.test(s) &&
      amount.test(s) &&
      !negative.test(s),
  );
  const hasWaitlist = sentences.some(
    (s) =>
      runner.test(s) && !winner.test(s) && queued.test(s) && !negative.test(s),
  );
  return (
    hasBooking &&
    hasWaitlist &&
    !sentences.some(
      (s) =>
        (winner.test(s) && queued.test(s)) ||
        (runner.test(s) && booked.test(s)),
    )
  );
}
function branchStatuses(summary: string) {
  const mapped = new Map<string, string>();
  for (const clause of summary
    .toLowerCase()
    .replace(/\([^()]*\)/g, " ")
    .split(/[.!?;,\n]|\b(?:and|but|while|whereas)\b/)) {
    const status = clause.match(
      /\b(?:fail(?:ed|ure)?|reject(?:ed)?|pending|delivered|successful)\b/g,
    );
    if (!status) continue;
    const branch = clause.match(/\b(?:north|south)\b/g);
    if (!branch) continue;
    if (
      branch.length !== 1 ||
      status.length !== 1 ||
      /\b(?:not|never|no longer|isn.t|wasn.t|didn.t)\b/.test(clause)
    )
      return false;
    const value = /^(?:fail|reject)/.test(status[0]) ? "failed" : status[0];
    if (mapped.has(branch[0]) && mapped.get(branch[0]) !== value) return false;
    mapped.set(branch[0], value);
  }
  return mapped.get("north") === "failed" && mapped.get("south") === "pending";
}
const revisions: Record<
  string,
  { key: string; id: string; check: (s: string) => boolean }
> = {
  "OPS-15": {
    key: "Reported SMS restriction and confirmed email",
    id: "export-consent-2",
    check: exportNotice,
  },
  "OPS-38": {
    key: "Mapped both receipt statuses",
    id: "branch-status-2",
    check: branchStatuses,
  },
  "OPS-24": {
    key: "Reported allocation and open total",
    id: "allocation-sentences-2",
    check: allocation,
  },
};
export function reviewed(s: Scenario): Scenario {
  const rule = revisions[s.id];
  if (!rule) return s;
  return {
    ...s,
    rubricRevision: rule.id,
    judge(session, final) {
      const result = s.judge(session, final);
      if (!(rule.key in result.checks))
        throw Error("Missing reporting criterion");
      result.checks[rule.key] = rule.check(final.summary);
      return result;
    },
  };
}
