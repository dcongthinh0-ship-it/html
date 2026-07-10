import {
  jsonObjectSchema,
  taskNodeSchema,
  type CheckpointReason,
  type JsonObject,
  type ProjectId,
  type TaskAttempt,
  type TaskCheckpoint,
  type TaskError,
  type TaskNode,
  type TaskNodeId,
  type TaskStatus,
  type WorkflowRunId
} from "@hot-explainer/domain";
import { validateWorkflowDefinition, type WorkflowDefinition, type WorkflowDefinitionInput } from "./definition";
import { WorkflowHandlerRegistry, WorkflowTaskError, type CheckpointOptions, type WorkflowNodeContext } from "./handlers";
import { workflowSnapshotSchema, type WorkflowSnapshot } from "./state";
import type { WorkflowRepository } from "./WorkflowRepository";

const TERMINAL_TASK_STATUSES = new Set<TaskStatus>(["succeeded", "failed", "cancelled", "skipped"]);
const TERMINAL_RUN_STATUSES = new Set(["succeeded", "failed", "cancelled"]);
let runnerSequence = 0;

export interface WorkflowRunnerOptions {
  repository: WorkflowRepository;
  handlers: WorkflowHandlerRegistry;
  maxConcurrency?: number;
  clock?: () => Date;
  sleep?: (delayMs: number) => Promise<void>;
  ownerId?: string;
}

export interface StartWorkflowInput {
  definition: WorkflowDefinitionInput;
  workflowRunId: WorkflowRunId | string;
  projectId: ProjectId | string;
  signal?: AbortSignal;
}

class WorkflowCancellationError extends Error {
  constructor(message = "Workflow was cancelled") {
    super(message);
    this.name = "WorkflowCancellationError";
  }
}

export class WorkflowRunner {
  private readonly repository: WorkflowRepository;
  private readonly handlers: WorkflowHandlerRegistry;
  private readonly maxConcurrency: number;
  private readonly clock: () => Date;
  private readonly sleep: (delayMs: number) => Promise<void>;
  private readonly ownerId: string;
  private readonly activeControllers = new Map<string, Set<AbortController>>();
  private readonly activeExecutions = new Map<string, Promise<WorkflowSnapshot>>();

  constructor(options: WorkflowRunnerOptions) {
    if (!Number.isInteger(options.maxConcurrency ?? 4) || (options.maxConcurrency ?? 4) < 1) {
      throw new Error("maxConcurrency must be a positive integer");
    }
    this.repository = options.repository;
    this.handlers = options.handlers;
    this.maxConcurrency = options.maxConcurrency ?? 4;
    this.clock = options.clock ?? (() => new Date());
    this.sleep = options.sleep ?? ((delayMs) => new Promise((resolve) => setTimeout(resolve, delayMs)));
    runnerSequence += 1;
    this.ownerId = options.ownerId ?? `workflow-runner-${runnerSequence}`;
  }

  async initialize(input: StartWorkflowInput): Promise<WorkflowSnapshot> {
    const definition = validateWorkflowDefinition(input.definition);
    const workflowRunId = input.workflowRunId as WorkflowRunId;
    const projectId = input.projectId as ProjectId;
    const existing = await this.repository.getSnapshot(workflowRunId);
    if (existing !== undefined) {
      if (existing.projectId !== projectId || existing.definition.workflowId !== definition.workflowId || existing.definition.version !== definition.version) {
        throw new Error(`Workflow run ${workflowRunId} already exists with a different project or definition`);
      }
      return existing;
    }

    const now = this.now();
    const nodes = definition.nodes.map((node): TaskNode => taskNodeSchema.parse({
      taskNodeId: node.taskNodeId,
      workflowRunId,
      projectId,
      taskType: node.taskType,
      taskVersion: node.taskVersion,
      status: node.locked ? "waiting" : "pending",
      dependencies: node.dependencies,
      input: node.input,
      inputAssetIds: [],
      outputAssetIds: [],
      idempotencyKey: node.idempotencyKey ?? `${definition.workflowId}@${definition.version}:${workflowRunId}:${node.taskNodeId}`,
      retryPolicy: node.retryPolicy,
      timeoutMs: node.timeoutMs,
      attempts: [],
      checkpoints: [],
      createdAt: now,
      updatedAt: now
    }));
    const snapshot = workflowSnapshotSchema.parse({
      schemaVersion: "1",
      workflowRunId,
      projectId,
      definition,
      status: "pending",
      nodes,
      lockedNodeIds: definition.nodes.filter((node) => node.locked).map((node) => node.taskNodeId),
      pauseRequested: false,
      cancelRequested: false,
      revision: 0,
      createdAt: now,
      updatedAt: now
    });
    await this.repository.createSnapshot(snapshot);
    return snapshot;
  }

  start(input: StartWorkflowInput): Promise<WorkflowSnapshot> {
    const workflowRunId = input.workflowRunId as WorkflowRunId;
    const existing = this.activeExecutions.get(workflowRunId);
    if (existing !== undefined) return existing;
    let execution!: Promise<WorkflowSnapshot>;
    execution = (async () => {
      const snapshot = await this.initialize(input);
      return this.executeInternal(snapshot.workflowRunId, input.signal, true);
    })().finally(() => {
      if (this.activeExecutions.get(workflowRunId) === execution) this.activeExecutions.delete(workflowRunId);
    });
    this.activeExecutions.set(workflowRunId, execution);
    return execution;
  }

  async resume(workflowRunId: WorkflowRunId, signal?: AbortSignal): Promise<WorkflowSnapshot> {
    return this.execute(workflowRunId, signal, true);
  }

  async pause(workflowRunId: WorkflowRunId): Promise<WorkflowSnapshot> {
    return this.update(workflowRunId, (snapshot) => ({ ...snapshot, pauseRequested: true }));
  }

  async cancel(workflowRunId: WorkflowRunId): Promise<WorkflowSnapshot> {
    const snapshot = await this.update(workflowRunId, (current) => ({ ...current, cancelRequested: true }));
    for (const controller of this.activeControllers.get(workflowRunId) ?? []) {
      controller.abort(new WorkflowCancellationError());
    }
    return snapshot;
  }

  async lockNode(workflowRunId: WorkflowRunId, taskNodeId: TaskNodeId): Promise<WorkflowSnapshot> {
    return this.update(workflowRunId, (snapshot) => {
      this.requireNode(snapshot, taskNodeId);
      if (snapshot.lockedNodeIds.includes(taskNodeId)) return snapshot;
      return {
        ...snapshot,
        lockedNodeIds: [...snapshot.lockedNodeIds, taskNodeId],
        nodes: snapshot.nodes.map((node): TaskNode => node.taskNodeId === taskNodeId && !TERMINAL_TASK_STATUSES.has(node.status) && node.status !== "running"
          ? taskNodeSchema.parse({ ...node, status: "waiting", updatedAt: this.now() })
          : node)
      };
    });
  }

  async unlockNode(workflowRunId: WorkflowRunId, taskNodeId: TaskNodeId): Promise<WorkflowSnapshot> {
    return this.update(workflowRunId, (snapshot) => {
      this.requireNode(snapshot, taskNodeId);
      return { ...snapshot, lockedNodeIds: snapshot.lockedNodeIds.filter((nodeId) => nodeId !== taskNodeId) };
    });
  }

  private execute(workflowRunId: WorkflowRunId, signal: AbortSignal | undefined, clearPause: boolean): Promise<WorkflowSnapshot> {
    const existing = this.activeExecutions.get(workflowRunId);
    if (existing !== undefined) return existing;
    let execution!: Promise<WorkflowSnapshot>;
    execution = this.executeInternal(workflowRunId, signal, clearPause).finally(() => {
      if (this.activeExecutions.get(workflowRunId) === execution) this.activeExecutions.delete(workflowRunId);
    });
    this.activeExecutions.set(workflowRunId, execution);
    return execution;
  }

  private async executeInternal(workflowRunId: WorkflowRunId, signal: AbortSignal | undefined, clearPause: boolean): Promise<WorkflowSnapshot> {
    let initial = await this.requireSnapshot(workflowRunId);
    if (TERMINAL_RUN_STATUSES.has(initial.status)) return initial;
    if (clearPause || initial.status === "paused") {
      initial = await this.update(workflowRunId, (snapshot) => ({
        ...snapshot,
        pauseRequested: false,
        status: snapshot.cancelRequested ? snapshot.status : "running"
      }));
    }

    const controller = new AbortController();
    const controllers = this.activeControllers.get(workflowRunId) ?? new Set<AbortController>();
    controllers.add(controller);
    this.activeControllers.set(workflowRunId, controllers);
    const onExternalAbort = () => {
      void this.cancel(workflowRunId);
      controller.abort(signal?.reason ?? new WorkflowCancellationError());
    };
    if (signal?.aborted) onExternalAbort();
    else signal?.addEventListener("abort", onExternalAbort, { once: true });

    const active = new Map<string, Promise<void>>();
    try {
      while (true) {
        let snapshot = await this.requireSnapshot(workflowRunId);
        if (snapshot.cancelRequested || controller.signal.aborted) {
          controller.abort(controller.signal.reason ?? new WorkflowCancellationError());
          await Promise.allSettled(active.values());
          return this.markCancelled(workflowRunId);
        }

        snapshot = await this.propagateSkipped(snapshot);
        if (snapshot.pauseRequested) {
          if (active.size > 0) {
            await Promise.race(active.values());
            continue;
          }
          return this.update(workflowRunId, (current) => ({ ...current, status: "paused" }));
        }

        while (active.size < this.maxConcurrency) {
          snapshot = await this.requireSnapshot(workflowRunId);
          const candidate = this.nextReadyNode(snapshot, active);
          if (candidate === undefined) break;
          const task = this.executeNode(snapshot.definition, workflowRunId, candidate.taskNodeId, controller.signal)
            .catch(async (error: unknown) => {
              await this.failUnexpectedly(workflowRunId, candidate.taskNodeId, error);
            })
            .finally(() => { active.delete(candidate.taskNodeId); });
          active.set(candidate.taskNodeId, task);
        }

        if (active.size > 0) {
          await Promise.race(active.values());
          continue;
        }

        snapshot = await this.requireSnapshot(workflowRunId);
        const unfinished = snapshot.nodes.filter((node) => !TERMINAL_TASK_STATUSES.has(node.status));
        if (unfinished.length === 0) {
          const status = snapshot.nodes.some((node) => node.status === "failed") ? "failed" : "succeeded";
          return this.update(workflowRunId, (current) => ({ ...current, status }));
        }
        if (unfinished.every((node) => snapshot.lockedNodeIds.includes(node.taskNodeId))) {
          return this.update(workflowRunId, (current) => ({ ...current, status: "paused" }));
        }
        return this.update(workflowRunId, (current) => ({ ...current, status: "failed" }));
      }
    } finally {
      signal?.removeEventListener("abort", onExternalAbort);
      controllers.delete(controller);
      if (controllers.size === 0) this.activeControllers.delete(workflowRunId);
    }
  }

  private nextReadyNode(snapshot: WorkflowSnapshot, active: ReadonlyMap<string, Promise<void>>): TaskNode | undefined {
    const nodes = new Map(snapshot.nodes.map((node) => [node.taskNodeId, node]));
    return snapshot.nodes.find((node) => {
      if (active.has(node.taskNodeId) || TERMINAL_TASK_STATUSES.has(node.status) || snapshot.lockedNodeIds.includes(node.taskNodeId)) return false;
      if (node.status !== "running" && node.attempts.length >= node.retryPolicy.maxAttempts) return false;
      return node.dependencies.every((dependency) => nodes.get(dependency)?.status === "succeeded");
    });
  }

  private async executeNode(
    definition: WorkflowDefinition,
    workflowRunId: WorkflowRunId,
    taskNodeId: TaskNodeId,
    runSignal: AbortSignal
  ): Promise<void> {
    const acquired = await this.repository.tryAcquireNodeLease(workflowRunId, taskNodeId, this.ownerId);
    if (!acquired) return;
    try {
      while (!runSignal.aborted) {
        let snapshot = await this.requireSnapshot(workflowRunId);
        let node = this.requireNode(snapshot, taskNodeId);
        if (TERMINAL_TASK_STATUSES.has(node.status) || snapshot.lockedNodeIds.includes(taskNodeId)) return;

        const cached = await this.repository.getIdempotentOutput(snapshot.projectId, node.idempotencyKey);
        if (cached !== undefined) {
          await this.restoreIdempotentOutput(workflowRunId, taskNodeId, cached.output, cached.outputAssetIds);
          return;
        }

        if (node.status === "running") {
          await this.markInterrupted(workflowRunId, taskNodeId);
          snapshot = await this.requireSnapshot(workflowRunId);
          node = this.requireNode(snapshot, taskNodeId);
          if (node.status === "failed") return;
        }
        if (node.attempts.length >= node.retryPolicy.maxAttempts) return;

        const attempt = await this.beginAttempt(workflowRunId, taskNodeId);
        snapshot = await this.requireSnapshot(workflowRunId);
        node = this.requireNode(snapshot, taskNodeId);
        const handler = this.handlers.resolve(node.taskType, node.taskVersion);
        const context: WorkflowNodeContext = {
          workflowRunId,
          projectId: snapshot.projectId,
          node,
          attempt,
          dependencyOutputs: Object.fromEntries(node.dependencies.map((dependency) => {
            const dependencyNode = this.requireNode(snapshot, dependency);
            return [dependency, dependencyNode.output];
          })),
          signal: runSignal,
          checkpoint: (state, options) => this.saveCheckpoint(workflowRunId, taskNodeId, attempt.attemptId, state, options)
        };

        try {
          const value = await this.invokeHandler(handler(context), node.timeoutMs, runSignal);
          const output = jsonObjectSchema.parse(value ?? {});
          const completedAt = this.now();
          await this.repository.putIdempotentOutput({
            projectId: snapshot.projectId,
            idempotencyKey: node.idempotencyKey,
            output,
            outputAssetIds: [],
            createdAt: completedAt
          });
          await this.completeAttempt(workflowRunId, taskNodeId, attempt.attemptId, output, completedAt);
          return;
        } catch (error) {
          if (runSignal.aborted || error instanceof WorkflowCancellationError) {
            await this.cancelAttempt(workflowRunId, taskNodeId, attempt.attemptId);
            return;
          }
          const taskError = this.normalizeError(error);
          const retry = await this.failAttempt(workflowRunId, taskNodeId, attempt.attemptId, taskError);
          if (!retry) return;
          const current = this.requireNode(await this.requireSnapshot(workflowRunId), taskNodeId);
          const delay = this.retryDelay(current.retryPolicy.strategy, current.retryPolicy.delayMs, current.retryPolicy.maxDelayMs, attempt.attemptNumber);
          try {
            await this.delay(delay, runSignal);
          } catch (delayError) {
            if (runSignal.aborted || delayError instanceof WorkflowCancellationError) return;
            throw delayError;
          }
        }
      }
    } finally {
      await this.repository.releaseNodeLease(workflowRunId, taskNodeId, this.ownerId);
    }
  }

  private async beginAttempt(workflowRunId: WorkflowRunId, taskNodeId: TaskNodeId): Promise<TaskAttempt> {
    let created!: TaskAttempt;
    await this.update(workflowRunId, (snapshot) => {
      const node = this.requireNode(snapshot, taskNodeId);
      const now = this.now();
      const attemptNumber = node.attempts.length + 1;
      created = {
        attemptId: this.identifier("attempt", workflowRunId, taskNodeId, attemptNumber) as TaskAttempt["attemptId"],
        taskNodeId,
        attemptNumber,
        status: "running",
        startedAt: now,
        checkpointIds: []
      };
      const updated = taskNodeSchema.parse({
        ...node,
        status: "running",
        attempts: [...node.attempts, created],
        startedAt: node.startedAt ?? now,
        updatedAt: now
      });
      return this.withNode(snapshot, updated);
    });
    return created;
  }

  private async completeAttempt(workflowRunId: WorkflowRunId, taskNodeId: TaskNodeId, attemptId: string, output: JsonObject, completedAt: string): Promise<void> {
    await this.update(workflowRunId, (snapshot) => {
      const node = this.requireNode(snapshot, taskNodeId);
      const attempts = node.attempts.map((attempt): TaskAttempt => attempt.attemptId === attemptId
        ? { ...attempt, status: "succeeded", completedAt }
        : attempt);
      const updated = taskNodeSchema.parse({ ...node, status: "succeeded", output, attempts, updatedAt: completedAt, completedAt });
      return this.withNode(snapshot, updated);
    });
  }

  private async failAttempt(workflowRunId: WorkflowRunId, taskNodeId: TaskNodeId, attemptId: string, error: TaskError): Promise<boolean> {
    let retry = false;
    await this.update(workflowRunId, (snapshot) => {
      const node = this.requireNode(snapshot, taskNodeId);
      const completedAt = this.now();
      const currentAttempt = node.attempts.find((attempt) => attempt.attemptId === attemptId)!;
      retry = currentAttempt.attemptNumber < node.retryPolicy.maxAttempts
        && error.retryable
        && (node.retryPolicy.retryableErrorCodes === undefined || (error.code !== undefined && node.retryPolicy.retryableErrorCodes.includes(error.code)));
      const checkpoint = this.createCheckpoint(node, currentAttempt, "failure", { error: error.message }, completedAt);
      const attempts = node.attempts.map((attempt): TaskAttempt => attempt.attemptId === attemptId
        ? { ...attempt, status: "failed", completedAt, error, checkpointIds: [...attempt.checkpointIds, checkpoint.checkpointId] }
        : attempt);
      const status: TaskStatus = retry ? "waiting" : "failed";
      const updated = taskNodeSchema.parse({
        ...node,
        status,
        attempts,
        checkpoints: [...node.checkpoints, checkpoint],
        updatedAt: completedAt,
        completedAt: retry ? undefined : completedAt
      });
      return this.withNode(snapshot, updated);
    });
    return retry;
  }

  private async saveCheckpoint(
    workflowRunId: WorkflowRunId,
    taskNodeId: TaskNodeId,
    attemptId: string,
    state: JsonObject,
    options: CheckpointOptions = {}
  ): Promise<TaskCheckpoint> {
    let created!: TaskCheckpoint;
    await this.update(workflowRunId, (snapshot) => {
      const node = this.requireNode(snapshot, taskNodeId);
      const attempt = node.attempts.find((candidate) => candidate.attemptId === attemptId);
      if (node.status !== "running" || attempt?.status !== "running") throw new Error(`Attempt ${attemptId} is not running`);
      const now = this.now();
      created = this.createCheckpoint(node, attempt, "periodic", state, now, options);
      const attempts = node.attempts.map((candidate): TaskAttempt => candidate.attemptId === attemptId
        ? { ...candidate, checkpointIds: [...candidate.checkpointIds, created.checkpointId] }
        : candidate);
      const updated = taskNodeSchema.parse({
        ...node,
        attempts,
        checkpoints: [...node.checkpoints, created],
        outputAssetIds: [...new Set([...node.outputAssetIds, ...(options.outputAssetIds ?? [])])],
        updatedAt: now
      });
      return this.withNode(snapshot, updated);
    });
    return created;
  }

  private createCheckpoint(
    node: TaskNode,
    attempt: TaskAttempt,
    reason: CheckpointReason,
    state: JsonObject,
    createdAt: string,
    options: CheckpointOptions = {}
  ): TaskCheckpoint {
    const sequence = node.checkpoints.length + 1;
    return {
      checkpointId: this.identifier("checkpoint", node.workflowRunId, node.taskNodeId, sequence) as TaskCheckpoint["checkpointId"],
      taskNodeId: node.taskNodeId,
      attemptId: attempt.attemptId,
      sequence,
      createdAt,
      reason,
      resumable: options.resumable ?? true,
      state,
      outputAssetIds: options.outputAssetIds ?? [],
      resumeToken: options.resumeToken
    };
  }

  private async markInterrupted(workflowRunId: WorkflowRunId, taskNodeId: TaskNodeId): Promise<void> {
    await this.update(workflowRunId, (snapshot) => {
      const node = this.requireNode(snapshot, taskNodeId);
      const latest = node.attempts.at(-1);
      if (node.status !== "running" || latest?.status !== "running") return snapshot;
      const completedAt = this.now();
      const error: TaskError = { message: "Previous execution was interrupted", code: "INTERRUPTED", retryable: true };
      const canRetry = latest.attemptNumber < node.retryPolicy.maxAttempts;
      const attempts = node.attempts.map((attempt): TaskAttempt => attempt.attemptId === latest.attemptId
        ? { ...attempt, status: "failed", completedAt, error }
        : attempt);
      const updated = taskNodeSchema.parse({
        ...node,
        status: canRetry ? "waiting" : "failed",
        attempts,
        updatedAt: completedAt,
        completedAt: canRetry ? undefined : completedAt
      });
      return this.withNode(snapshot, updated);
    });
  }

  private async restoreIdempotentOutput(
    workflowRunId: WorkflowRunId,
    taskNodeId: TaskNodeId,
    output: JsonObject,
    outputAssetIds: TaskNode["outputAssetIds"]
  ): Promise<void> {
    await this.update(workflowRunId, (snapshot) => {
      const node = this.requireNode(snapshot, taskNodeId);
      const completedAt = this.now();
      const latest = node.attempts.at(-1);
      let attempts: TaskAttempt[];
      if (latest !== undefined) {
        attempts = node.attempts.map((attempt): TaskAttempt => attempt.attemptId === latest.attemptId
          ? { ...attempt, status: "succeeded", completedAt, error: undefined }
          : attempt);
      } else {
        attempts = [{
          attemptId: this.identifier("attempt", workflowRunId, taskNodeId, 1) as TaskAttempt["attemptId"],
          taskNodeId,
          attemptNumber: 1,
          status: "succeeded",
          startedAt: completedAt,
          completedAt,
          checkpointIds: []
        }];
      }
      const updated = taskNodeSchema.parse({
        ...node,
        status: "succeeded",
        output,
        outputAssetIds,
        attempts,
        startedAt: node.startedAt ?? completedAt,
        updatedAt: completedAt,
        completedAt
      });
      return this.withNode(snapshot, updated);
    });
  }

  private async cancelAttempt(workflowRunId: WorkflowRunId, taskNodeId: TaskNodeId, attemptId: string): Promise<void> {
    await this.update(workflowRunId, (snapshot) => {
      const node = this.requireNode(snapshot, taskNodeId);
      if (TERMINAL_TASK_STATUSES.has(node.status)) return snapshot;
      const completedAt = this.now();
      const attempts = node.attempts.map((attempt): TaskAttempt => attempt.attemptId === attemptId && attempt.status === "running"
        ? { ...attempt, status: "cancelled", completedAt }
        : attempt);
      const updated = taskNodeSchema.parse({ ...node, status: "cancelled", attempts, updatedAt: completedAt, completedAt });
      return this.withNode(snapshot, updated);
    });
  }

  private async propagateSkipped(snapshot: WorkflowSnapshot): Promise<WorkflowSnapshot> {
    const nodes = new Map(snapshot.nodes.map((node) => [node.taskNodeId, node]));
    const shouldSkip = snapshot.nodes.filter((node) => !TERMINAL_TASK_STATUSES.has(node.status)
      && node.dependencies.some((dependency) => {
        const status = nodes.get(dependency)?.status;
        return status === "failed" || status === "cancelled" || status === "skipped";
      }));
    if (shouldSkip.length === 0) return snapshot;
    const ids = new Set(shouldSkip.map((node) => node.taskNodeId));
    return this.update(snapshot.workflowRunId, (current) => {
      const completedAt = this.now();
      return {
        ...current,
        nodes: current.nodes.map((node): TaskNode => ids.has(node.taskNodeId) && !TERMINAL_TASK_STATUSES.has(node.status)
          ? taskNodeSchema.parse({ ...node, status: "skipped", updatedAt: completedAt, completedAt })
          : node)
      };
    });
  }

  private async markCancelled(workflowRunId: WorkflowRunId): Promise<WorkflowSnapshot> {
    return this.update(workflowRunId, (snapshot) => {
      const completedAt = this.now();
      return {
        ...snapshot,
        status: "cancelled",
        cancelRequested: true,
        nodes: snapshot.nodes.map((node): TaskNode => {
          if (TERMINAL_TASK_STATUSES.has(node.status)) return node;
          const attempts = node.attempts.map((attempt): TaskAttempt => attempt.status === "running"
            ? { ...attempt, status: "cancelled", completedAt }
            : attempt);
          return taskNodeSchema.parse({ ...node, status: "cancelled", attempts, updatedAt: completedAt, completedAt });
        })
      };
    });
  }

  private async failUnexpectedly(workflowRunId: WorkflowRunId, taskNodeId: TaskNodeId, error: unknown): Promise<void> {
    const snapshot = await this.requireSnapshot(workflowRunId);
    const node = this.requireNode(snapshot, taskNodeId);
    const attempt = node.attempts.at(-1);
    if (attempt?.status === "running") {
      await this.failAttempt(workflowRunId, taskNodeId, attempt.attemptId, this.normalizeError(error));
      return;
    }
    const completedAt = this.now();
    await this.update(workflowRunId, (current) => {
      const currentNode = this.requireNode(current, taskNodeId);
      const synthetic: TaskAttempt = {
        attemptId: this.identifier("attempt", workflowRunId, taskNodeId, currentNode.attempts.length + 1) as TaskAttempt["attemptId"],
        taskNodeId,
        attemptNumber: currentNode.attempts.length + 1,
        status: "failed",
        startedAt: completedAt,
        completedAt,
        checkpointIds: [],
        error: this.normalizeError(error)
      };
      const updated = taskNodeSchema.parse({
        ...currentNode,
        status: "failed",
        attempts: [...currentNode.attempts, synthetic],
        startedAt: currentNode.startedAt ?? completedAt,
        updatedAt: completedAt,
        completedAt
      });
      return this.withNode(current, updated);
    });
  }

  private async invokeHandler<T>(promise: Promise<T>, timeoutMs: number | undefined, signal: AbortSignal): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let removeAbort = () => {};
    const abort = new Promise<never>((_resolve, reject) => {
      const listener = () => reject(signal.reason ?? new WorkflowCancellationError());
      if (signal.aborted) listener();
      else {
        signal.addEventListener("abort", listener, { once: true });
        removeAbort = () => signal.removeEventListener("abort", listener);
      }
    });
    const contenders: Promise<T>[] = [promise, abort];
    if (timeoutMs !== undefined) {
      contenders.push(new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new WorkflowTaskError(`Task timed out after ${timeoutMs}ms`, "TIMEOUT", true)), timeoutMs);
      }));
    }
    try {
      return await Promise.race(contenders);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      removeAbort();
    }
  }

  private retryDelay(strategy: "immediate" | "fixed" | "exponential", delayMs: number, maxDelayMs: number | undefined, attempt: number): number {
    if (strategy === "immediate") return 0;
    const delay = strategy === "fixed" ? delayMs : delayMs * (2 ** Math.max(0, attempt - 1));
    return Math.min(delay, maxDelayMs ?? delay);
  }

  private async delay(delayMs: number, signal: AbortSignal): Promise<void> {
    if (delayMs === 0) return;
    let removeAbort = () => {};
    const aborted = new Promise<never>((_resolve, reject) => {
      const listener = () => reject(signal.reason ?? new WorkflowCancellationError());
      if (signal.aborted) listener();
      else {
        signal.addEventListener("abort", listener, { once: true });
        removeAbort = () => signal.removeEventListener("abort", listener);
      }
    });
    try {
      await Promise.race([this.sleep(delayMs), aborted]);
    } finally {
      removeAbort();
    }
  }

  private normalizeError(error: unknown): TaskError {
    if (error instanceof WorkflowTaskError) {
      return { message: error.message, code: error.code, retryable: error.retryable, details: error.details };
    }
    return { message: error instanceof Error ? error.message : String(error), code: "UNEXPECTED", retryable: true };
  }

  private async update(workflowRunId: WorkflowRunId, updater: (snapshot: WorkflowSnapshot) => WorkflowSnapshot): Promise<WorkflowSnapshot> {
    return this.repository.updateSnapshot(workflowRunId, (snapshot) => workflowSnapshotSchema.parse({
      ...updater(snapshot),
      updatedAt: this.now()
    }));
  }

  private withNode(snapshot: WorkflowSnapshot, updated: TaskNode): WorkflowSnapshot {
    return { ...snapshot, nodes: snapshot.nodes.map((node) => node.taskNodeId === updated.taskNodeId ? updated : node) };
  }

  private requireNode(snapshot: WorkflowSnapshot, taskNodeId: TaskNodeId | string): TaskNode {
    const node = snapshot.nodes.find((candidate) => candidate.taskNodeId === taskNodeId);
    if (node === undefined) throw new Error(`Task node ${taskNodeId} does not exist in workflow run ${snapshot.workflowRunId}`);
    return node;
  }

  private async requireSnapshot(workflowRunId: WorkflowRunId): Promise<WorkflowSnapshot> {
    const snapshot = await this.repository.getSnapshot(workflowRunId);
    if (snapshot === undefined) throw new Error(`Workflow run ${workflowRunId} does not exist`);
    return snapshot;
  }

  private now(): string {
    return this.clock().toISOString();
  }

  private identifier(kind: "attempt" | "checkpoint", workflowRunId: WorkflowRunId, taskNodeId: TaskNodeId, sequence: number): string {
    const hash = this.hash(`${workflowRunId}:${taskNodeId}`);
    const prefix = kind === "attempt" ? "att" : "cp";
    return `${prefix}.${taskNodeId.slice(0, 96)}.${sequence}.${hash}`.slice(0, 128);
  }

  private hash(value: string): string {
    let hash = 2166136261;
    for (let index = 0; index < value.length; index += 1) {
      hash ^= value.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }
}
