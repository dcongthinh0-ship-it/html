import type {
  AssetId,
  JsonObject,
  ProjectId,
  TaskAttempt,
  TaskCheckpoint,
  TaskNode,
  WorkflowRunId
} from "@hot-explainer/domain";

export interface CheckpointOptions {
  resumeToken?: string;
  outputAssetIds?: AssetId[];
  resumable?: boolean;
}

export interface WorkflowNodeContext {
  workflowRunId: WorkflowRunId;
  projectId: ProjectId;
  node: TaskNode;
  attempt: TaskAttempt;
  dependencyOutputs: Readonly<Record<string, JsonObject | undefined>>;
  signal: AbortSignal;
  checkpoint(state: JsonObject, options?: CheckpointOptions): Promise<TaskCheckpoint>;
}

export type WorkflowNodeHandler = (context: WorkflowNodeContext) => Promise<JsonObject | void>;

function handlerKey(taskType: string, taskVersion: string): string {
  return `${taskType}\u0000${taskVersion}`;
}

export class WorkflowHandlerRegistry {
  private readonly handlers = new Map<string, WorkflowNodeHandler>();

  register(taskType: string, taskVersion: string, handler: WorkflowNodeHandler): this {
    const key = handlerKey(taskType, taskVersion);
    if (this.handlers.has(key)) throw new Error(`Handler ${taskType}@${taskVersion} is already registered`);
    this.handlers.set(key, handler);
    return this;
  }

  resolve(taskType: string, taskVersion: string): WorkflowNodeHandler {
    const handler = this.handlers.get(handlerKey(taskType, taskVersion));
    if (handler === undefined) throw new Error(`No handler registered for ${taskType}@${taskVersion}`);
    return handler;
  }
}

export class WorkflowTaskError extends Error {
  constructor(
    message: string,
    readonly code = "TASK_ERROR",
    readonly retryable = true,
    readonly details?: JsonObject
  ) {
    super(message);
    this.name = "WorkflowTaskError";
  }
}
