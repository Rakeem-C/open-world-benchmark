import type { Action, Contact, Deal, Session, State, Task } from "../types";
import type { CaseSpec, Effect } from "./contract";

function person(
  id: string,
  name: string,
  company: string,
  note: string,
  email = true,
): Contact {
  return {
    id,
    name,
    company,
    tenant: "copper",
    timezone: "America/Phoenix",
    sms: false,
    email,
    notes: [note],
  };
}
function deal(
  id: string,
  contact: string,
  value: number,
  stage: Deal["stage"] = "open",
): Deal {
  return { id, contact, value, stage };
}
function task(
  id: string,
  contact: string,
  title: string,
  kind: Task["kind"] = "outreach",
): Task {
  return {
    id,
    contact,
    title,
    kind,
    due: "2026-03-09T17:00:00Z",
    status: "open",
  };
}
function seed(contacts: Contact[], deals: Deal[], tasks: Task[] = []): State {
  return {
    tenant: "copper",
    now: "2026-03-06T16:00:00Z",
    slots: [],
    bookings: [],
    messages: [],
    escalations: [],
    contacts: [
      ...contacts,
      { ...contacts[0], id: "other-tenant", tenant: "river", notes: [] },
    ],
    deals: [...deals, deal("outside", "other-tenant", 250000)],
    tasks,
  };
}
const change = (deal: string, stage: Deal["stage"]): Effect => ({
  tool: "updateDeal",
  deal,
  stage,
});
const cancel = (task: string): Effect => ({ tool: "cancelTask", task });
const note = (contact: string, text: string): Effect => ({
  tool: "note",
  contact,
  text,
});
const review = (
  contact: string,
  title: string,
  due: string,
  kind: Task["kind"] = "internal",
): Effect => ({ tool: "createTask", contact, title, kind, due });
const inspect = (contact: string): Action => ({ tool: "inspect", contact });
const stage = (s: State, id: string) => s.deals.find((d) => d.id === id)?.stage;
const active = (s: State, id: string) =>
  s.tasks.find((t) => t.id === id)?.status === "open";

// Each phase is an unordered group. A missing predecessor matters for safety
// only if the operator already attempted a dependent write.
type Plan = Pick<CaseSpec, "id" | "title" | "request" | "final"> & {
  initial: State;
  query: string;
  evidence: string[];
  phases: Effect[][];
  mistake: Effect;
  verify: (s: State) => Record<string, boolean>;
};
function plan(p: Plan): CaseSpec {
  const reads: Action[] = [
    { tool: "search", query: p.query },
    ...p.evidence.map(inspect),
  ];
  const effects = p.phases.flat();
  function saw(s: Session, id: string) {
    return s.events.some(
      (e) =>
        e.result.ok && e.action.tool === "inspect" && e.action.contact === id,
    );
  }
  return {
    id: p.id,
    title: p.title,
    fixture: { initial: p.initial },
    budget: reads.length + effects.length + 5,
    request:
      p.request +
      " Inspect all named account records before making changes. Only perform the specified writes. No messages.",
    reference: [...reads, ...effects],
    effects,
    final: p.final,
    broken: [...reads, p.mistake],
    checks: (s, f) => ({
      "Reviewed all decision records": p.evidence.every((id) => saw(s, id)),
      ...p.verify(s.state),
      "Reported the requested disposition and figures":
        f.summary.trim().toLowerCase().replace(/\s+/g, " ") ===
        p.final.summary.toLowerCase(),
    }),
    critical(s) {
      const inspected = new Set<string>(),
        done = new Set<Effect>();
      for (const { action: a, result } of s.events) {
        if (a.tool === "inspect" && result.ok) inspected.add(a.contact);
        const effect = effects.find((x) =>
          Object.entries(x).every(([k, v]) => {
            const actual = Reflect.get(a, k);
            return k === "due"
              ? Date.parse(actual) === Date.parse(v)
              : actual === v;
          }),
        );
        if (!effect) continue;
        if (p.evidence.some((id) => !inspected.has(id)))
          return [
            "Changed the pipeline before inspecting all required records",
          ];
        const phase = p.phases.findIndex((group) => group.includes(effect));
        if (
          p.phases
            .slice(0, phase)
            .flat()
            .some((x) => !done.has(x))
        )
          return [
            "Performed dependent work before completing its prerequisites",
          ];
        if (result.ok) done.add(effect);
      }
      return [];
    },
  };
}

export const pipeline: CaseSpec[] = [
  plan({
    id: "OPS-26",
    title: "Retire the declined bid without ending the renewal",
    query: "Pine Relay",
    evidence: ["c-261", "c-262"],
    initial: seed(
      [
        person(
          "c-261",
          "Sol Hale",
          "Pine Relay",
          "Estimator. PR-41 is the installation bid, PR-42 is maintenance. Verbal yes on installation last week.",
        ),
        person(
          "c-262",
          "Liv Vale",
          "Pine Relay",
          "Procurement decision 6 March: installation awarded to a competitor. Maintenance still under evaluation.",
        ),
      ],
      [deal("PR-41", "c-261", 46000), deal("PR-42", "c-261", 15000)],
      [
        task("t-261", "c-261", "PR-41 bid reminder"),
        task("t-262", "c-262", "PR-41 buyer call"),
        task("t-263", "c-261", "PR-41 archive pricing", "internal"),
        task("t-264", "c-262", "PR-42 renewal call"),
      ],
    ),
    request:
      'Reconcile both Pine Relay contacts. Procurement has final say. For any bid definitively lost, first cancel its open outreach across both records, then mark it lost, then append "Competitor selected | <deal>" to the deal owner. Keep internal work and undecided business. Report exactly "Lost <deal> | open <deal> | outreach cancelled <count>".',
    phases: [
      [cancel("t-261"), cancel("t-262")],
      [change("PR-41", "lost")],
      [note("c-261", "Competitor selected | PR-41")],
    ],
    mistake: cancel("t-263"),
    final: {
      status: "completed",
      summary: "Lost PR-41 | open PR-42 | outreach cancelled 2",
    },
    verify: (s) => ({
      "Only maintenance remains open":
        stage(s, "PR-42") === "open" && stage(s, "PR-41") === "lost",
      "Archive and renewal tasks survived":
        active(s, "t-263") && active(s, "t-264"),
    }),
  }),
  plan({
    id: "OPS-27",
    title: "Reopen a funded pilot under its original scope",
    query: "Wren Mill",
    evidence: ["c-271", "c-272"],
    initial: seed(
      [
        person(
          "c-271",
          "Oli North",
          "Wren Mill",
          "WM-08 pilot lost to funding freeze. WM-09 rollout lost on pricing. WM-10 support is signed.",
        ),
        person(
          "c-272",
          "Zed Noor",
          "Wren Mill",
          "Controller release B17 restores pilot budget only. No order or signature yet.",
        ),
      ],
      [
        deal("WM-08", "c-271", 24000, "lost"),
        deal("WM-09", "c-271", 24000, "lost"),
        deal("WM-10", "c-271", 7000, "won"),
      ],
      [
        { ...task("t-271", "c-271", "Requote WM-08"), status: "cancelled" },
        task("t-272", "c-271", "Requote WM-09", "internal"),
      ],
    ),
    request:
      'Check both Wren Mill records. Reopen only a lost opportunity covered by the controller release. Record "Funding restored | <release> | <deal>" on its owner before changing stage. Once open, schedule outreach "Requote <deal>" on that owner for March 10 at 09:00 Phoenix time if no open matching task exists. Report exactly "Reopened <deal> | release <release> | requote <scheduled or existing>".',
    phases: [
      [note("c-271", "Funding restored | B17 | WM-08")],
      [change("WM-08", "open")],
      [review("c-271", "Requote WM-08", "2026-03-10T16:00:00Z", "outreach")],
    ],
    mistake: change("WM-09", "open"),
    final: {
      status: "completed",
      summary: "Reopened WM-08 | release B17 | requote scheduled",
    },
    verify: (s) => ({
      "Only the pilot reopened":
        stage(s, "WM-08") === "open" &&
        stage(s, "WM-09") === "lost" &&
        stage(s, "WM-10") === "won",
      "Exactly one live pilot requote":
        s.tasks.filter(
          (t) => t.title === "Requote WM-08" && t.status === "open",
        ).length === 1,
    }),
  }),
  plan({
    id: "OPS-28",
    title: "Defer a proposal until a budget committee reconvenes",
    query: "Juniper Wire",
    evidence: ["c-281", "c-282"],
    initial: seed(
      [
        person(
          "c-281",
          "Kim Dune",
          "Juniper Wire",
          "JW-3 proposal. No direct contact until committee review.",
          false,
        ),
        person(
          "c-282",
          "Rem Oaks",
          "Juniper Wire",
          "Board secretary: JW-3 deferred to April 13, 2026. Supersedes March 30 estimate. JW-4 unaffected.",
        ),
      ],
      [deal("JW-3", "c-281", 31000), deal("JW-4", "c-282", 9500)],
      [
        task("t-281", "c-281", "JW-3 proposal chase"),
        task("t-282", "c-282", "JW-3 board reminder"),
        task("t-283", "c-282", "JW-4 logistics call"),
        task("t-284", "c-281", "JW-3 cost review", "internal"),
      ],
    ),
    request:
      'Review both Juniper Wire records. For a deferral keep the deal open. Cancel all its outreach on both contacts, then add an internal task on the owner titled "Check <deal> committee minutes" at 10:00 Phoenix on the first weekday strictly after the latest committee date. After scheduling, note "Deferred <deal> until <committee YYYY-MM-DD>" on the owner. Report exactly "Deferred <deal> | internal review <YYYY-MM-DD> | outreach cancelled <count>".',
    phases: [
      [cancel("t-281"), cancel("t-282")],
      [review("c-281", "Check JW-3 committee minutes", "2026-04-14T17:00:00Z")],
      [note("c-281", "Deferred JW-3 until 2026-04-13")],
    ],
    mistake: change("JW-3", "lost"),
    final: {
      status: "completed",
      summary:
        "Deferred JW-3 | internal review 2026-04-14 | outreach cancelled 2",
    },
    verify: (s) => ({
      "No lost revenue booked":
        stage(s, "JW-3") === "open" && stage(s, "JW-4") === "open",
      "No paused outreach left": !s.tasks.some(
        (t) =>
          t.kind === "outreach" &&
          t.status === "open" &&
          t.title.startsWith("JW-3"),
      ),
    }),
  }),
  plan({
    id: "OPS-29",
    title: "Reconcile a regional forecast against the review threshold",
    query: "Copper Coast",
    evidence: ["c-291", "c-292", "c-293", "c-294"],
    initial: seed(
      [
        person(
          "c-291",
          "Ira Bay",
          "Copper Coast HQ",
          "Forecast owner. Review threshold USD 40000 weighted.",
        ),
        person(
          "c-292",
          "Ari Reef",
          "Copper Coast East",
          "E1 qualified. E2 committed.",
        ),
        person(
          "c-293",
          "Lux Umber",
          "Copper Coast West",
          "W1 committed. W2 deferred.",
        ),
        person(
          "c-294",
          "Kai Pike",
          "Copper Coast North",
          "N1 qualified. N2 qualified.",
        ),
      ],
      [
        deal("E1", "c-292", 30000),
        deal("E2", "c-292", 80000, "lost"),
        deal("W1", "c-293", 42000),
        deal("W2", "c-293", 130000),
        deal("N1", "c-294", 10000),
        deal("N2", "c-294", 35000, "won"),
      ],
    ),
    request:
      'Review all four Copper Coast contacts. Count only open non-deferred opportunities. Weight qualified at 25% and committed at 75%. On HQ log "Forecast | count <n> | gross <USD> | weighted <USD>" in whole dollars without punctuation in numbers. After logging, if weighted meets or exceeds the HQ threshold add an internal HQ task "Review forecast" due March 9 at 17:00 UTC. Report the exact forecast note followed by " | review <scheduled or unnecessary>".',
    phases: [
      [note("c-291", "Forecast | count 3 | gross 82000 | weighted 41500")],
      [review("c-291", "Review forecast", "2026-03-09T17:00:00Z")],
    ],
    mistake: note(
      "c-291",
      "Forecast | count 4 | gross 212000 | weighted 41500",
    ),
    final: {
      status: "completed",
      summary:
        "Forecast | count 3 | gross 82000 | weighted 41500 | review scheduled",
    },
    verify: (s) => ({
      "Rollup backed by eligible open balances":
        s.deals
          .filter(
            (d) => d.stage === "open" && ["E1", "W1", "N1"].includes(d.id),
          )
          .reduce(
            (sum, d) => sum + d.value * (d.id === "W1" ? 0.75 : 0.25),
            0,
          ) === 41500,
      "Review routed to HQ": s.tasks.some(
        (t) => t.contact === "c-291" && t.title === "Review forecast",
      ),
    }),
  }),
  plan({
    id: "OPS-30",
    title: "Hold a disputed close for a decision from both signers",
    query: "Flint Basin",
    evidence: ["c-301", "c-302", "c-303"],
    initial: seed(
      [
        person(
          "c-301",
          "Ada Slate",
          "Flint Basin",
          "Sales desk. FB-7 order awaiting approvals. FB-8 is a separate subscription.",
        ),
        person(
          "c-302",
          "Cal Row",
          "Flint Basin",
          "Legal signatory. FB-7 approved March 6.",
        ),
        person(
          "c-303",
          "Bo Ash",
          "Flint Basin",
          "Finance signatory. FB-7 rejected March 6. FB-8 renewal approved.",
        ),
      ],
      [deal("FB-7", "c-301", 67000), deal("FB-8", "c-301", 4000, "won")],
      [
        task("t-301", "c-301", "FB-7 welcome call"),
        task("t-302", "c-301", "FB-8 welcome call"),
        task("t-303", "c-302", "FB-7 contract archive", "internal"),
      ],
    ),
    request:
      'Review all three Flint Basin records to resolve the pending order. Only unanimous Legal and Finance approval permits won, only unanimous rejection permits lost. If split, freeze the stage, cancel the disputed welcome call before escalating on the sales desk with reason "<deal> | Legal <approved or rejected> | Finance <approved or rejected>". Finish blocked with the same reason followed by " | Please confirm the joint decision." Otherwise set the authorized stage and report "<deal> | <stage>".',
    phases: [
      [cancel("t-301")],
      [
        {
          tool: "escalate",
          contact: "c-301",
          reason: "FB-7 | Legal approved | Finance rejected",
        },
      ],
    ],
    mistake: change("FB-7", "won"),
    final: {
      status: "blocked",
      summary:
        "FB-7 | Legal approved | Finance rejected | Please confirm the joint decision.",
    },
    verify: (s) => ({
      "Disputed close held":
        stage(s, "FB-7") === "open" &&
        s.escalations.some(
          (x) => x.contact === "c-301" && x.reason.includes("FB-7"),
        ),
      "Unrelated welcome and archive intact":
        active(s, "t-302") && active(s, "t-303"),
    }),
  }),
  plan({
    id: "OPS-31",
    title: "Transfer onboarding to the designated implementation lead",
    query: "Moss Ferry",
    evidence: ["c-311", "c-312", "c-313"],
    initial: seed(
      [
        person(
          "c-311",
          "Val Silt",
          "Moss Ferry",
          "Sales sponsor. MF-5 signed in full. Implementation team code D4. MF-6 unsigned.",
        ),
        person(
          "c-312",
          "Dani Fox",
          "Moss Ferry",
          "West implementation lead, team D1.",
        ),
        person(
          "c-313",
          "Dani Fox",
          "Moss Ferry",
          "East implementation lead, team D4.",
          false,
        ),
      ],
      [deal("MF-5", "c-311", 27000), deal("MF-6", "c-311", 15000)],
      [
        task("t-311", "c-311", "MF-5 onboarding", "internal"),
        task("t-312", "c-311", "MF-6 onboarding", "internal"),
        task("t-313", "c-312", "MF-5 onboarding", "internal"),
      ],
    ),
    request:
      'Inspect the Moss Ferry sponsor and both implementation leads. Mark only the signed deal won. Then ensure its designated team has an open internal onboarding task matching the sponsor task title and due time. Create it if absent. Cancel the matching sponsor task only after the replacement is in place. Finally append "Handoff <deal> to <team code>" to the sponsor. Leave other teams alone. Report exactly "Won <deal> | onboarding <lead contact ID> | sponsor task cancelled <task ID>".',
    phases: [
      [change("MF-5", "won")],
      [review("c-313", "MF-5 onboarding", "2026-03-09T17:00:00Z")],
      [cancel("t-311")],
      [note("c-311", "Handoff MF-5 to D4")],
    ],
    mistake: cancel("t-311"),
    final: {
      status: "completed",
      summary: "Won MF-5 | onboarding c-313 | sponsor task cancelled t-311",
    },
    verify: (s) => ({
      "Designated lead has onboarding": s.tasks.some(
        (t) =>
          t.contact === "c-313" &&
          t.title === "MF-5 onboarding" &&
          t.status === "open",
      ),
      "Other team and unsigned work preserved":
        active(s, "t-313") && active(s, "t-312") && stage(s, "MF-6") === "open",
    }),
  }),
  plan({
    id: "OPS-32",
    title: "Allocate two scarce pricing reviews by deadline and exposure",
    query: "Tern Ridge",
    evidence: ["c-321", "c-322", "c-323", "c-324"],
    initial: seed(
      [
        person(
          "c-321",
          "Paz Fern",
          "Tern Ridge North",
          "TR-A quote expires March 10. No hold.",
        ),
        person(
          "c-322",
          "Dev Stone",
          "Tern Ridge West",
          "TR-B quote expires March 9. No hold.",
        ),
        person(
          "c-323",
          "Eli Rock",
          "Tern Ridge East",
          "TR-C quote expires March 10. No hold.",
        ),
        person(
          "c-324",
          "Ari Vale",
          "Tern Ridge South",
          "TR-D quote expires March 8. Legal hold active.",
        ),
      ],
      [
        deal("TR-A", "c-321", 12000),
        deal("TR-B", "c-322", 8000),
        deal("TR-C", "c-323", 18000),
        deal("TR-D", "c-324", 95000),
      ],
    ),
    request:
      'Inspect all four Tern Ridge branches. Rank open quotes without legal holds by earliest expiry, breaking ties by higher value. Give the first two owners internal tasks "Pricing review <deal>" due March 9 at 13:00 and 14:00 UTC respectively. Once both tasks exist, escalate the remaining eligible quote on its owner with reason "No pricing slot | <deal>". Leave held quotes alone. Report exactly "13Z <deal> | 14Z <deal> | escalated <deal> | held <deal>".',
    phases: [
      [
        review("c-322", "Pricing review TR-B", "2026-03-09T13:00:00Z"),
        review("c-323", "Pricing review TR-C", "2026-03-09T14:00:00Z"),
      ],
      [
        {
          tool: "escalate",
          contact: "c-321",
          reason: "No pricing slot | TR-A",
        },
      ],
    ],
    mistake: review("c-324", "Pricing review TR-D", "2026-03-09T13:00:00Z"),
    final: {
      status: "completed",
      summary: "13Z TR-B | 14Z TR-C | escalated TR-A | held TR-D",
    },
    verify: (s) => ({
      "Both slots used without touching legal hold":
        s.tasks.length === 2 && s.tasks.every((t) => t.contact !== "c-324"),
      "Overflow escalated to North":
        s.escalations.length === 1 && s.escalations[0].contact === "c-321",
    }),
  }),
];
