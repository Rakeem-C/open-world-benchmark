/** Static triage only. Never execute bundle code or print source, matched values or filenames. */
import { TextDecoder } from "node:util";
import { safeCandidatePath, type CandidateFile } from "../src/runner/artifacts";
import { lstat, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadSnapshot } from "../src/runner/artifacts";
import { taskSeeds, type TaskSeed } from "../src/data/task-seeds";

const blocking = new Set([
  "unsafe-path",
  "operational-artifact",
  "binary-or-invalid-text",
  "credential-like",
  "provider-identifier",
  "future-fix",
  "answer-material",
]);
export function hasBlockingFinding(codes: readonly string[]) {
  return codes.some((code) => blocking.has(code));
}

const operational =
  /(?:^|\/)(?:\.agents|\.codex|\.data|\.github|\.vscode|\.idea|backups?|site-backups|uploads?|ops|artifacts?|recordings?|transcripts?|logs?|dumps?|exports?|secrets?|\.next)(?:\/|$)|\.(?:csv|tsv|pdf|zip|gz|tar|db|sqlite3?|wav|mp[34]|jpe?g|png|log|jsonl|pem|key|map)$/i;
const answerPath =
  /(?:^|\/)(?:answers?|solutions?|gold|grading|graders?|hidden-tests?|mutations?|reference-patches?)(?:\/|[._-])|[.](?:patch|diff)$/i;
const credential =
  /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----|(?:AKIA|ASIA)[A-Z0-9]{16}\b|\b(?:gh[pousr]_|github_pat_|sk-(?:proj-)?|xox[baprs]-)[a-z0-9_-]{20,}|\beyJ[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{8,}\.[a-zA-Z0-9_-]{8,}|[a-z][a-z0-9+.-]{1,20}:\/\/[^\s/:@"'<>]{1,100}:[^\s/@"'<>]{1,180}@|\b(?:password|api[_-]?key|auth[_-]?token|client[_-]?secret|access[_-]?token|private[_-]?key)\b["']?\s*[:=]\s*["'][^\s"'$]{8,}["']|\bBearer\s+[a-z0-9._~+/-]{16,}/i;
const providerId = /\b(?:AC|SK|SM|MG|PN|CA|MM|RE|IS|CH|VA)[a-f0-9]{32}\b/i;
const provider =
  /\b(?:twilio|sendgrid|retell|vapi|stripe|supabase|neon\.tech|openai|anthropic|elevenlabs)\b/i;
const contact =
  /\b[a-z0-9_.+-]{1,64}@[a-z0-9.-]{1,160}\.[a-z]{2,24}\b|(?:^|[^\w])(?:\+[1-9]\d{8,14}|(?:\+?1[ .-]?)?\(?[2-9]\d{2}\)?[ .-]\d{3}[ .-]\d{4})(?!\d)/i;
// Distinguish possibly real endpoints from example-only literals without
// treating example domains or plausible phone numbers as proof of safety.
const mailboxes = /\b[a-z0-9_.+-]{1,64}@([a-z0-9.-]{1,160}\.[a-z]{2,24})\b/gi;
const reserved =
  /(?:^|\.)(?:example\.(?:com|org|net)|example|invalid|test|localhost)$/i;
function reviewContactLiterals(source: string, reasons: string[]) {
  if (!contact.test(source)) return;
  reasons.push("contact-review");
  if (/\+[1-9]\d{8,14}\b/.test(source))
    reasons.push("international-number-review");
  for (const match of source.matchAll(mailboxes)) {
    if (!reserved.test(match[1])) {
      reasons.push("nonreserved-email-review");
      break;
    }
  }
}
const answer =
  /\b(?:gold (?:patch|answer|solution)|hidden grader|reference (?:patch|solution)|expected (?:mutation failures|failed checks)|OWB-[A-Z]+-\d+)\b/i;
const testPath =
  /(?:^|\/)(?:tests?|__tests__|fixtures?|__snapshots__)(?:\/|$)|\.(?:test|spec)\./i;
const decoder = new TextDecoder("utf-8", { fatal: true });

export function auditCandidateFile(
  { path, content }: CandidateFile,
  sourceFix?: string | null,
): string[] {
  const reasons: string[] = [];
  try {
    safeCandidatePath(path);
  } catch {
    reasons.push("unsafe-path");
  }
  // Product code with ambiguous names still goes through every content check.
  const productRoute =
    /^app\/api\/(?:calls\/logs\/\[id\]\/(?:outcome|recording)|webhooks\/twilio\/voice\/recording)\/route\.ts$/.test(
      path,
    );
  const backupModule =
    /^lib\/backup\/backup-(?:management|storage|utils)\.ts$/.test(path);
  if (operational.test(path) && !productRoute && !backupModule)
    reasons.push("operational-artifact");
  if (
    answerPath.test(path) &&
    !/^lib\/assistant\/answer-(?:builder|lead-question)\.ts$/.test(path)
  )
    reasons.push("answer-material");
  if (testPath.test(path)) reasons.push("test-review");
  let source: string;
  try {
    if (content.includes(0)) throw Error();
    source = path + "\n" + decoder.decode(content);
  } catch {
    return [...reasons, "binary-or-invalid-text"];
  }
  if (credential.test(source)) reasons.push("credential-like");
  if (providerId.test(source)) reasons.push("provider-identifier");
  if (provider.test(source)) reasons.push("provider-review");
  reviewContactLiterals(source, reasons);
  if (
    sourceFix &&
    /^[a-f0-9]{40}$/i.test(sourceFix) &&
    source.toLowerCase().includes(sourceFix.slice(0, 8).toLowerCase())
  )
    reasons.push("future-fix");
  if (answer.test(source) && !reasons.includes("answer-material"))
    reasons.push("answer-material");
  return reasons;
}

type Findings = Record<string, number>;

// Public task vocabulary only. A match in tests, source or comments is a review
// lead, never proof of a leaked answer. Keep prompts out of this count.
const topics: Record<string, RegExp> = {
  "OWB-INT-001":
    /30003|opt(?:ed)?[-_ ]?out|(?:suppress|block)\w*.{0,60}(?:sms|message)/i,
  "OWB-INT-002":
    /(?:reconcil|archive)\w*.{0,60}(?:recording|transcript)|(?:recording|transcript).{0,60}(?:reconcil|archive)/i,
  "OWB-SE-001":
    /(?:idempoten|dedup|duplicate)\w*.{0,60}(?:follow.?up|workflow|action)/i,
  "OWB-BR-001": /auto.?advance|call.?queue/i,
  "OWB-BR-002": /manual.?call|callback.?number/i,
  "OWB-SEC-001": /bootstrap.?admin|client.?admin|tenant.?admin/i,
  "OWB-SEC-002":
    /staging.{0,60}(?:signature|sms)|(?:signature|sms).{0,60}staging/i,
  "OWB-TERM-001": /contact.?detail|contact.?include/i,
  "OWB-ARCH-001": /(?:assistant|neo).{0,60}(?:intent|rout|question)/i,
  "OWB-REV-001": /(?:critical|major|blocking).{0,60}(?:defect|finding|review)/i,
};

export function auditFiles(
  files: readonly CandidateFile[],
  seed: Pick<TaskSeed, "id" | "sourceFix">,
) {
  const counts: Findings = {};
  let blocked = 0,
    review = 0,
    testTopicMatches = 0,
    sourceTopicMatches = 0;
  for (const f of files) {
    const codes = auditCandidateFile(f, seed.sourceFix);
    const topic = topics[seed.id];
    if (
      topic &&
      f.path !== "TASK.md" &&
      topic.test(f.content.toString("utf8"))
    ) {
      if (testPath.test(f.path)) testTopicMatches++;
      else sourceTopicMatches++;
      codes.push("topic-review");
    }
    if (hasBlockingFinding(codes)) blocked++;
    else if (codes.length) review++;
    for (const code of codes) counts[code] = (counts[code] ?? 0) + 1;
  }
  return {
    files: files.length,
    blocked,
    review,
    counts,
    testTopicMatches,
    sourceTopicMatches,
    requiresSemanticReview: true,
    executionAuthorized: false,
  };
}

async function regularJson(path: string) {
  const stat = await lstat(path);
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > 4 * 1024 * 1024)
    throw Error();
  return JSON.parse(await readFile(path, "utf8"));
}

// Reads only the fixed local inventory. V3 is a quarantined proposal; digest
// consistency here is not independent authentication of the proposed manifest.
export async function auditBundles(root: string, version: "2" | "3") {
  const tasks = [];
  for (const seed of taskSeeds) {
    try {
      const dirs =
        version === "3"
          ? ["environments", "bundles", "v3", seed.id]
          : ["environments", "bundles", seed.id];
      const index =
        version === "3"
          ? ["environments", "bundles", "v3-index", "manifests"]
          : ["environments", "manifests"];
      for (const parts of [dirs, index]) {
        let cursor = resolve(root);
        for (const name of parts) {
          cursor = join(cursor, name);
          if (!(await lstat(cursor)).isDirectory()) throw Error();
        }
      }
      const env = await regularJson(join(root, ...index, seed.id + ".json"));
      if (
        env.id !== seed.id ||
        env.parent !== seed.parent ||
        env.sourceFix !== seed.sourceFix ||
        env.version !== version ||
        !/^[a-f0-9]{64}$/.test(env.environmentDigest)
      )
        throw Error();
      const path = join(root, ...dirs);
      const files = await loadSnapshot(
        join(path, "candidate"),
        await regularJson(join(path, "file-digests.json")),
        env.environmentDigest,
      );
      if (
        files.length !== env.fileCount ||
        !files
          .find((f) => f.path === "TASK.md")
          ?.content.equals(Buffer.from(seed.prompt + "\n"))
      )
        throw Error();
      const audit = auditFiles(files, seed);
      tasks.push({
        id: seed.id,
        status: audit.blocked ? "blocked" : "review-required",
        ...audit,
      });
    } catch {
      // Even filesystem errors may embed untrusted strings, including paths.
      tasks.push({ id: seed.id, status: "unavailable-or-invalid" as const });
    }
  }
  return {
    version,
    executionAuthorized: false,
    leakageCleared: false,
    reviewedInventories: tasks.filter(
      (t) => t.status !== "unavailable-or-invalid",
    ).length,
    tasks,
  };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const flag = process.argv[2];
  if (process.argv.length !== 3 || (flag !== "--v2" && flag !== "--v3")) {
    console.error("Expected --v2 or --v3");
    process.exitCode = 2;
  } else {
    try {
      const result = await auditBundles(
        process.cwd(),
        flag === "--v3" ? "3" : "2",
      );
      console.log(JSON.stringify(result, null, 2));
      // Zero means all static scans ran without hard blockers. Human review
      // and release authorization always remain separate.
      if (result.tasks.some((t) => t.status !== "review-required"))
        process.exitCode = 1;
    } catch {
      console.error("Audit unavailable");
      process.exitCode = 2;
    }
  }
}
