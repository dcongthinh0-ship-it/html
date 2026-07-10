import type { ProjectId, TaskNodeId, WorkflowRunId } from "@hot-explainer/domain";
import { idempotentOutputSchema, workflowSnapshotSchema, type IdempotentOutput, type WorkflowSnapshot } from "./state";
import type { WorkflowRepository, WorkflowSnapshotUpdater } from "./WorkflowRepository";

function clone<T>(value: T): T {
  return structuredClone(value);
}

export class InMemoryWorkflowRepository implements WorkflowRepository {
  private readonly snapshots = new Map<string, WorkflowSnapshot>();
  private readonly idempotentOutputs = new Map<string, IdempotentOutput>();
  private readonly leases = new Map<string, string>();

  async createSnapshot(snapshot: WorkflowSnapshot): Promise<void> {
    if (this.snapshots.has(snapshot.workflowRunId)) throw new Error(`Workflow run ${snapshot.workflowRunId} already exists`);
    const parsed = workflowSnapshotSchema.parse(snapshot);
    this.snapshots.set(parsed.workflowRunId, clone(parsed));
  }

  async getSnapshot(workflowRunId: WorkflowRunId): Promise<WorkflowSnapshot | undefined> {
    const snapshot = this.snapshots.get(workflowRunId);
    return snapshot === undefined ? undefined : clone(snapshot);
  }

  async updateSnapshot(workflowRunId: WorkflowRunId, updater: WorkflowSnapshotUpdater): Promise<WorkflowSnapshot> {
    const current = this.snapshots.get(workflowRunId);
    if (current === undefined) throw new Error(`Workflow run ${workflowRunId} does not exist`);
    const candidate = updater(clone(current));
    const parsed = workflowSnapshotSchema.parse({ ...candidate, revision: current.revision + 1 });
    this.snapshots.set(workflowRunId, clone(parsed));
    return clone(parsed);
  }

  async getIdempotentOutput(projectId: ProjectId, idempotencyKey: string): Promise<IdempotentOutput | undefined> {
    const output = this.idempotentOutputs.get(this.outputKey(projectId, idempotencyKey));
    return output === undefined ? undefined : clone(output);
  }

  async putIdempotentOutput(output: IdempotentOutput): Promise<void> {
    const parsed = idempotentOutputSchema.parse(output);
    const key = this.outputKey(parsed.projectId, parsed.idempotencyKey);
    const existing = this.idempotentOutputs.get(key);
    if (existing !== undefined && JSON.stringify(existing.output) !== JSON.stringify(parsed.output)) {
      throw new Error(`Idempotency key ${parsed.idempotencyKey} already has a different output`);
    }
    this.idempotentOutputs.set(key, clone(parsed));
  }

  async tryAcquireNodeLease(workflowRunId: WorkflowRunId, taskNodeId: TaskNodeId, ownerId: string): Promise<boolean> {
    const key = this.leaseKey(workflowRunId, taskNodeId);
    const current = this.leases.get(key);
    if (current !== undefined && current !== ownerId) return false;
    this.leases.set(key, ownerId);
    return true;
  }

  async releaseNodeLease(workflowRunId: WorkflowRunId, taskNodeId: TaskNodeId, ownerId: string): Promise<void> {
    const key = this.leaseKey(workflowRunId, taskNodeId);
    if (this.leases.get(key) === ownerId) this.leases.delete(key);
  }

  private outputKey(projectId: ProjectId, idempotencyKey: string): string {
    return `${projectId}\u0000${idempotencyKey}`;
  }

  private leaseKey(workflowRunId: WorkflowRunId, taskNodeId: TaskNodeId): string {
    return `${workflowRunId}\u0000${taskNodeId}`;
  }
}
