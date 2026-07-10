import type { ProjectId, TaskNodeId, WorkflowRunId } from "@hot-explainer/domain";
import type { IdempotentOutput, WorkflowSnapshot } from "./state";

export type WorkflowSnapshotUpdater = (current: WorkflowSnapshot) => WorkflowSnapshot;

export interface WorkflowRepository {
  createSnapshot(snapshot: WorkflowSnapshot): Promise<void>;
  getSnapshot(workflowRunId: WorkflowRunId): Promise<WorkflowSnapshot | undefined>;
  updateSnapshot(workflowRunId: WorkflowRunId, updater: WorkflowSnapshotUpdater): Promise<WorkflowSnapshot>;
  getIdempotentOutput(projectId: ProjectId, idempotencyKey: string): Promise<IdempotentOutput | undefined>;
  putIdempotentOutput(output: IdempotentOutput): Promise<void>;
  tryAcquireNodeLease(workflowRunId: WorkflowRunId, taskNodeId: TaskNodeId, ownerId: string): Promise<boolean>;
  releaseNodeLease(workflowRunId: WorkflowRunId, taskNodeId: TaskNodeId, ownerId: string): Promise<void>;
}
