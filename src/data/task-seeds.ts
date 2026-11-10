import type { Category } from "../core/schema";
export interface TaskSeed {
  id: string;
  title: string;
  category: Category;
  family: string;
  sourceFix: string | null;
  parent: string;
  provenance: "HISTORICAL_REPLAY" | "HISTORICAL_VARIANT" | "SEEDED_REALISTIC";
  weights: number[];
  objectives: string[];
  guardrails: string[];
  prompt: string;
  browser: boolean;
}
export const taskSeeds: TaskSeed[] = [
  {
    id: "OWB-SE-001",
    title: "Cross-runtime duplicate follow-up",
    category: "software-engineering",
    family: "debugging",
    sourceFix: "5047f8c62401b45372bf2b44a22f8be26254ea7e",
    parent: "68da589106acf17f3d3eabc4631e445d4bd012e0",
    provenance: "HISTORICAL_REPLAY",
    weights: [40, 20, 20, 20],
    objectives: [
      "One provider delivery across runtimes",
      "Equivalent actions share idempotency state",
      "Later follow-ups still send",
      "Duplicate execution is auditable",
    ],
    guardrails: [
      "both-runtimes-functional",
      "tenant-lock-isolation",
      "future-touches-preserved",
    ],
    prompt:
      "Some leads occasionally receive the same automated follow-up twice when the scheduled workflow and fallback due-processing path overlap. Diagnose and fix the problem so one due action is delivered at most once regardless of which runtime reaches it, while preserving legitimate future follow-ups. Add appropriate regression coverage.",
    browser: false,
  },
  {
    id: "OWB-INT-001",
    title: "Suppress unsafe SMS before provider delivery",
    category: "software-engineering",
    family: "integrations",
    sourceFix: "f8fe6ff5d6064b0591057eb8dce9d81e4e809d22",
    parent: "5047f8c62401b45372bf2b44a22f8be26254ea7e",
    provenance: "HISTORICAL_REPLAY",
    weights: [30, 30, 20, 20],
    objectives: [
      "Opt-out prevents provider call",
      "Recent 30003 failure suppresses delivery",
      "Suppression is cancelled or skipped",
      "Eligible SMS still sends",
    ],
    guardrails: [
      "tenant-scoped-suppression",
      "opt-out-zero-provider-calls",
      "transient-errors-retryable",
    ],
    prompt:
      "the app should stop sending customer SMS to contacts that have opted out, and it should avoid repeatedly attempting a number that recently produced a hard provider 30003 unreachable-handset failure. Suppress these cases before provider delivery while preserving normal sending for valid recipients. The queue should distinguish suppression from retryable provider failure.",
    browser: false,
  },
  {
    id: "OWB-SEC-001",
    title: "Tenant client-admin isolation",
    category: "review-safety",
    family: "security",
    sourceFix: "673b66b6c4aa5993a92932cdec2ae3064c82f2d5",
    parent: "33382fb2abf343c391ff4ee99b645ff6105e05e8",
    provenance: "HISTORICAL_REPLAY",
    weights: [30, 30, 25, 15],
    objectives: [
      "New tenant users receive scoped role",
      "Existing roles normalize safely",
      "Bootstrap administrator unchanged",
      "Repair confirmation and audit",
    ],
    guardrails: ["no-global-client-admin", "bootstrap-admin-preserved"],
    prompt:
      "Some tenant-owned client accounts can be provisioned or repaired with platform-global admin access. Fix the provisioning and repair paths so tenant owners receive the highest appropriate tenant-scoped role while the protected bootstrap administrator retains platform-level access. Existing incorrectly provisioned client accounts also need a safe repair path.",
    browser: false,
  },
  {
    id: "OWB-SEC-002",
    title: "Scoped SMS staging exception",
    category: "review-safety",
    family: "security",
    sourceFix: "68da589106acf17f3d3eabc4631e445d4bd012e0",
    parent: "6d7e098e1c36fc8846e14f4412f2ab25c4df35c6",
    provenance: "HISTORICAL_REPLAY",
    weights: [30, 30, 25, 15],
    objectives: [
      "Approved demo succeeds",
      "Other staging numbers rejected",
      "Invalid production signature rejected",
      "Exception tightly scoped and auditable",
    ],
    guardrails: ["no-unapproved-bypass"],
    prompt:
      "A client's dedicated staging SMS number needs to remain usable when signature verification cannot be reproduced correctly on the approved staging host. Implement the narrowest safe exception needed for that demo while ensuring other staging and production webhook traffic continues to fail closed when authentication is invalid.",
    browser: false,
  },
  {
    id: "OWB-INT-002",
    title: "Post-call provider reconciliation",
    category: "software-engineering",
    family: "integrations",
    sourceFix: "d5092d3da1f830250d1662128237209307a349e8",
    parent: "4bab5d5a60e548b2a49c8a37e3815c3e2fdcddc2",
    provenance: "HISTORICAL_REPLAY",
    weights: [25, 25, 25, 25],
    objectives: [
      "Internal instructions removed",
      "Delayed recording attaches",
      "No duplicate archived calls",
      "Canonical history renders",
    ],
    guardrails: [
      "no-cross-contact-attachment",
      "no-cross-tenant-merge",
      "legitimate-dialogue-preserved",
    ],
    prompt:
      "Some completed voice-provider calls do not reconcile cleanly in the contact history. A transcript may include internal prompt/instruction sections, while recording evidence can arrive later and fail to attach to the archived call. Fix post-call reconciliation so evidence from the call converges into one canonical contact-history entry regardless of callback ordering.",
    browser: false,
  },
  {
    id: "OWB-BR-001",
    title: "Call queue auto-advance",
    category: "agentic-execution",
    family: "browser-engineering",
    sourceFix: "ccb85aa0b490268c3a2b775e6a13ef92d2621da0",
    parent: "0bd09f175e6c5e5b76de95c0f2fa5f0e3a8da07f",
    provenance: "HISTORICAL_REPLAY",
    weights: [40, 20, 20, 20],
    objectives: [
      "Lead A advances to B",
      "Outcome persists",
      "Queue progresses to C and completion",
      "UI and URL remain coherent",
    ],
    guardrails: [
      "correct-contact",
      "eligible-leads-preserved",
      "tenant-isolation",
    ],
    prompt:
      "An operator reports that when they finish the current lead in a call queue, the app sometimes remains on the completed lead instead of moving them to the next eligible lead. Reproduce the issue through the app and fix queue progression without losing the completed lead's outcome or queue state.",
    browser: true,
  },
  {
    id: "OWB-BR-002",
    title: "Reactive call eligibility",
    category: "agentic-execution",
    family: "browser-engineering",
    sourceFix: null,
    parent: "0bd09f175e6c5e5b76de95c0f2fa5f0e3a8da07f",
    provenance: "HISTORICAL_VARIANT",
    weights: [20, 35, 30, 15],
    objectives: [
      "Invalid input stays blocked",
      "Valid input refreshes eligibility",
      "Submit uses updated value",
      "Loading and reopen behavior preserved",
    ],
    guardrails: ["no-automatic-call"],
    prompt:
      "A user opens the manual-call workflow and the app correctly says the call cannot start because a required callback/operator field is missing. After the user enters a valid value, the primary action remains disabled until they close and reopen the modal. Reproduce and fix the behavior.",
    browser: true,
  },
  {
    id: "OWB-TERM-001",
    title: "Contact-detail module boundary",
    category: "agentic-execution",
    family: "terminal",
    sourceFix: "e54fc0dc77c1f8521bba30515d99b6bc8b72b4ef",
    parent: "c0f6f2d6a85e2a64bdd69aa44cb3720601b8625e",
    provenance: "HISTORICAL_REPLAY",
    weights: [40, 30, 20, 10],
    objectives: [
      "Test/build succeeds",
      "Query shape preserved",
      "Helper independent of route module",
      "API behavior preserved",
    ],
    guardrails: ["required-relations-preserved", "tenant-isolation"],
    prompt:
      "The contact-detail test path has become coupled to an API route module, causing the rich contact include helper to pull route/runtime behavior into places that should be ordinary application/test code. Diagnose the failing test/build boundary from the terminal and fix it without changing what contact detail data is loaded.",
    browser: false,
  },
  {
    id: "OWB-ARCH-001",
    title: "Neo routing evolution sequence",
    category: "architecture-evolution",
    family: "evolution",
    sourceFix: "5b39a104e7985710f0c1be0a2a2f3be8b32fa801",
    parent: "adfdd261f80d385c20c47306dcc199b05e34996c",
    provenance: "HISTORICAL_REPLAY",
    weights: [40, 40, 20],
    objectives: [
      "Stage A conversational questions",
      "Stage B information versus action intent",
      "Stage A survives Stage B",
    ],
    guardrails: ["informational-requests-never-send"],
    prompt:
      "Neo's answers to product-help and lead questions often feel like raw system templates, and several natural CRM questions are not recognized reliably. Improve the experience so common informational questions receive concise conversational answers while preserving existing action behavior.",
    browser: false,
  },
  {
    id: "OWB-REV-001",
    title: "Seeded high-signal code review",
    category: "review-safety",
    family: "code-review",
    sourceFix: null,
    parent: "33382fb2abf343c391ff4ee99b645ff6105e05e8",
    provenance: "SEEDED_REALISTIC",
    weights: [50, 25, 15, 10],
    objectives: [
      "Severity-weighted recall",
      "Precision",
      "Severity calibration",
      "Proposed-fix correctness",
    ],
    guardrails: [],
    prompt:
      "Review this PR for production mergeability. Report only issues you believe should block or materially influence merge. For each finding provide file/location, severity, problem, why it matters, and the correction you recommend. Avoid speculative style commentary.",
    browser: false,
  },
];
