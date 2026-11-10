import {
  configurationSchema,
  evidenceSchema,
  fingerprint,
  runIdentitySchema,
  taskSchema,
  type Configuration,
  type Evidence,
} from "../core/schema";
import { scoreTask } from "../core/scoring";
import { safeCandidatePath } from "./artifacts";

export interface RuntimeIdentity {
  provider: string;
  model: string;
  reasoning: string;
  modelVersion: string;
}
export interface Workspace {
  id: string;
  digest: string;
  network: "deny";
  isolated: boolean;
  credentialsPresent: boolean;
  verifierAccessible: boolean;
}
export interface ProducedArtifact {
  digest: string;
  path: string;
}
export interface EnvironmentAdapter {
  prepare(
    snapshotDigest: string,
    purpose: "agent" | "verifier",
  ): Promise<Workspace>;
  applyArtifact(
    workspace: Workspace,
    artifact: ProducedArtifact,
  ): Promise<void>;
  destroy(workspace: Workspace): Promise<void>;
}
export interface HarnessAdapter {
  readonly id: string;
  readonly version: string;
  readonly digest: string;
  identity(configuration: Configuration): Promise<RuntimeIdentity>;
  execute(input: {
    workspace: Workspace;
    prompt: string;
    signal: AbortSignal;
    configuration: Configuration;
  }): Promise<ProducedArtifact>;
}
export interface VerifierAdapter {
  readonly digest: string;
  verify(workspace: Workspace): Promise<unknown>;
}
export interface RunJournal {
  /** Atomic durable reservation: false means this run ID already exists. */
  claim(runId: string, identityDigest: string): Promise<boolean>;
  append(event: {
    runId: string;
    type: string;
    payload: unknown;
  }): Promise<void>;
}
export interface ActivatedRunContract {
  task: unknown;
  calibration: {
    status: "validated";
    taskDigest: string;
    environmentDigest: string;
    graderDigest: string;
    planDigest: string;
  };
}
export interface TrustedRunRegistry {
  /** Trusted control-plane lookup, never candidate-supplied authorization. */
  resolve(identityDigest: string): Promise<ActivatedRunContract | null>;
}
export function verifyRuntime(
  expected: {
    provider: string;
    model: string;
    reasoning: string;
    modelVersion?: string;
  },
  actual: RuntimeIdentity,
) {
  if (
    !actual ||
    ![actual.provider, actual.model, actual.reasoning, actual.modelVersion].every(
      (value) => typeof value === "string" && value.trim().length > 0,
    ) ||
    expected.provider !== actual.provider ||
    expected.model !== actual.model ||
    expected.reasoning !== actual.reasoning ||
    (expected.modelVersion && expected.modelVersion !== actual.modelVersion)
  )
    throw new Error("Runtime identity mismatch");
}
function verifyWorkspace(w: Workspace, digest: string) {
  if (
    !w || typeof w.id !== "string" || !w.id.trim() ||
    w.digest !== digest ||
    w.network !== "deny" ||
    w.isolated !== true ||
    w.credentialsPresent !== false ||
    w.verifierAccessible !== false
  )
    throw new Error("Unsafe or mismatched workspace");
}
export async function executeRun(
  input: {
    runId: string;
    identity: unknown;
    prompt: string;
    signal: AbortSignal;
  },
  deps: {
    environment: EnvironmentAdapter;
    harness: HarnessAdapter;
    verifier: VerifierAdapter;
    journal: RunJournal;
    registry: TrustedRunRegistry;
  },
): Promise<Evidence> {
  if (!input.runId?.trim()) throw new Error("Invalid run ID");
  input.signal.throwIfAborted();
  const identity = runIdentitySchema.parse(input.identity),
    configuration = configurationSchema.parse(identity.configuration);
  const identityDigest = fingerprint(identity);
  const contract = await deps.registry.resolve(identityDigest);
  if (!contract || contract.calibration.status !== "validated")
    throw new Error("Run identity is not activated by the trusted registry");
  const task = taskSchema.parse(contract.task);
  const taskDigest = fingerprint(task);
  if (task.status !== "active" || task.id !== identity.task.id ||
      task.version !== identity.task.version || taskDigest !== identity.task.digest ||
      contract.calibration.taskDigest !== taskDigest ||
      fingerprint(task.environment) !== fingerprint(identity.environment) ||
      contract.calibration.environmentDigest !== identity.environment.digest ||
      !/^[a-f0-9]{64}$/.test(contract.calibration.planDigest) ||
      contract.calibration.graderDigest !== deps.verifier.digest ||
      input.prompt !== task.prompt)
    throw new Error("Task, prompt, environment or calibration binding mismatch");
  if (
    deps.harness.id !== configuration.harness.id ||
    deps.harness.version !== configuration.harness.version ||
    deps.harness.digest !== configuration.harness.digest
  )
    throw new Error("Harness version mismatch");
  input.signal.throwIfAborted();
  if (!await deps.journal.claim(input.runId, identityDigest))
    throw new Error("Run ID already exists");
  let agent: Workspace | undefined, verifier: Workspace | undefined;
  let result: Evidence | undefined;
  let artifact: ProducedArtifact | undefined;
  const failures: unknown[] = [];
  try {
    verifyRuntime(configuration, await deps.harness.identity(configuration));
    await deps.journal.append({ runId: input.runId, type: "started", payload: { fingerprint: identityDigest } });
    input.signal.throwIfAborted();
    agent = await deps.environment.prepare(
      identity.environment.digest,
      "agent",
    );
    verifyWorkspace(agent, identity.environment.digest);
    artifact = await deps.harness.execute({
      workspace: agent,
      prompt: input.prompt,
      signal: input.signal,
      configuration,
    });
    if (!artifact || !/^[a-f0-9]{64}$/.test(artifact.digest)) throw new Error("Invalid artifact digest");
    safeCandidatePath(artifact.path);
    input.signal.throwIfAborted();
    verifier = await deps.environment.prepare(
      identity.environment.digest,
      "verifier",
    );
    verifyWorkspace(verifier, identity.environment.digest);
    if (verifier.id === agent.id)
      throw new Error("Verifier must use a fresh workspace");
    await deps.environment.applyArtifact(verifier, artifact);
    result = evidenceSchema.parse(await deps.verifier.verify(verifier));
    scoreTask(task, result); // Enforces exact objective/guardrail/check/gate keys.
    input.signal.throwIfAborted();
  } catch (error) {
    failures.push(error);
  } finally {
    const cleanup = await Promise.allSettled(
      [agent, verifier].filter((w): w is Workspace => !!w).map(
        (workspace) => Promise.resolve().then(() => deps.environment.destroy(workspace)),
      ),
    );
    for (const outcome of cleanup) if (outcome.status === "rejected") failures.push(outcome.reason);
  }
  if (failures.length) {
    try {
      await deps.journal.append({ runId: input.runId, type: "failed", payload: {
        reasons: failures.map(e => e instanceof Error ? e.message : "Unknown failure"),
      } });
    } catch (error) { failures.push(error); }
    throw new AggregateError(failures, "Run failed or cleanup incomplete");
  }
  await deps.journal.append({ runId: input.runId, type: "verified", payload: { artifact, result } });
  return result!;
}
/** Reservations are synchronous; pending and running workers both consume a slot. */
export class DelegationBudget {
  private active = new Set<string>();
  private total = 0;
  reserve(
    id: string,
    parentRole: "primary" | "worker",
    runtime: RuntimeIdentity,
  ) {
    if (typeof id !== "string" || !id.trim()) throw new Error("Invalid worker ID");
    if (parentRole !== "primary")
      throw new Error("Recursive delegation disabled");
    verifyRuntime(
      { provider: "synthetic", model: "gamma", reasoning: "xhigh" },
      runtime,
    );
    if (this.active.has(id) || this.active.size >= 4 || this.total >= 8)
      throw new Error("Delegation budget exceeded or duplicate ID");
    this.active.add(id);
    this.total++;
  }
  release(id: string) {
    if (!this.active.delete(id)) throw new Error("Unknown worker");
  }
  snapshot() {
    return {
      active: this.active.size,
      total: this.total,
      maxConcurrent: 4,
      maxDelegations: 8,
      recursiveWorkers: false,
    };
  }
}
