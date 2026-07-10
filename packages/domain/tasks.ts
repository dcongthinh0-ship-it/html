import { z } from "zod";
import {
  assetIdSchema,
  checkpointIdSchema,
  hasDuplicates,
  isAfterOrEqual,
  jsonObjectSchema,
  projectIdSchema,
  taskAttemptIdSchema,
  taskNodeIdSchema,
  timestampSchema,
  workflowRunIdSchema
} from "./identifiers";

export const TASK_STATUSES = [
  "pending",
  "ready",
  "running",
  "waiting",
  "paused",
  "succeeded",
  "failed",
  "cancelled",
  "skipped"
] as const;

export const taskStatusSchema = z.enum(TASK_STATUSES);
export type TaskStatus = z.infer<typeof taskStatusSchema>;

export const TASK_ATTEMPT_STATUSES = ["running", "succeeded", "failed", "cancelled"] as const;
export const taskAttemptStatusSchema = z.enum(TASK_ATTEMPT_STATUSES);
export type TaskAttemptStatus = z.infer<typeof taskAttemptStatusSchema>;

export const taskErrorSchema = z
  .object({
    message: z.string().min(1).max(10000),
    code: z.string().min(1).max(256).optional(),
    retryable: z.boolean().default(false),
    details: jsonObjectSchema.optional()
  })
  .strict();

export type TaskError = z.infer<typeof taskErrorSchema>;

export const taskAttemptMetricsSchema = z
  .object({
    durationMs: z.number().int().nonnegative().optional(),
    costUsd: z.number().nonnegative().finite().optional(),
    inputTokens: z.number().int().nonnegative().optional(),
    outputTokens: z.number().int().nonnegative().optional()
  })
  .strict();

export type TaskAttemptMetrics = z.infer<typeof taskAttemptMetricsSchema>;

export const taskAttemptSchema = z
  .object({
    attemptId: taskAttemptIdSchema,
    taskNodeId: taskNodeIdSchema,
    attemptNumber: z.number().int().positive(),
    status: taskAttemptStatusSchema,
    startedAt: timestampSchema,
    completedAt: timestampSchema.optional(),
    checkpointIds: z.array(checkpointIdSchema).default([]),
    traceId: z.string().min(1).max(256).optional(),
    metrics: taskAttemptMetricsSchema.optional(),
    error: taskErrorSchema.optional()
  })
  .strict()
  .superRefine((attempt, context) => {
    const terminal = attempt.status !== "running";

    if (terminal && attempt.completedAt === undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["completedAt"],
        message: "A terminal attempt requires completedAt"
      });
    }

    if (!terminal && attempt.completedAt !== undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["completedAt"],
        message: "A running attempt cannot have completedAt"
      });
    }

    if (attempt.completedAt !== undefined && !isAfterOrEqual(attempt.startedAt, attempt.completedAt)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["completedAt"],
        message: "completedAt cannot be earlier than startedAt"
      });
    }

    if (attempt.status === "failed" && attempt.error === undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["error"],
        message: "A failed attempt requires an error"
      });
    }

    if ((attempt.status === "running" || attempt.status === "succeeded") && attempt.error !== undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["error"],
        message: `${attempt.status} attempts cannot contain an error`
      });
    }

    if (hasDuplicates(attempt.checkpointIds)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["checkpointIds"],
        message: "checkpointIds cannot contain duplicates"
      });
    }
  });

export type TaskAttempt = z.infer<typeof taskAttemptSchema>;

export const CHECKPOINT_REASONS = ["periodic", "pause", "failure", "manual", "nodeBoundary"] as const;
export const checkpointReasonSchema = z.enum(CHECKPOINT_REASONS);
export type CheckpointReason = z.infer<typeof checkpointReasonSchema>;

export const taskCheckpointSchema = z
  .object({
    checkpointId: checkpointIdSchema,
    taskNodeId: taskNodeIdSchema,
    attemptId: taskAttemptIdSchema,
    sequence: z.number().int().positive(),
    createdAt: timestampSchema,
    reason: checkpointReasonSchema.default("periodic"),
    resumable: z.boolean().default(true),
    state: jsonObjectSchema.default({}),
    outputAssetIds: z.array(assetIdSchema).default([]),
    resumeToken: z.string().min(1).max(4096).optional()
  })
  .strict()
  .superRefine((checkpoint, context) => {
    if (hasDuplicates(checkpoint.outputAssetIds)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["outputAssetIds"],
        message: "outputAssetIds cannot contain duplicates"
      });
    }
  });

export type TaskCheckpoint = z.infer<typeof taskCheckpointSchema>;

export const retryPolicySchema = z
  .object({
    maxAttempts: z.number().int().min(1).max(100).default(1),
    strategy: z.enum(["immediate", "fixed", "exponential"]).default("immediate"),
    delayMs: z.number().int().nonnegative().default(0),
    maxDelayMs: z.number().int().nonnegative().optional(),
    retryableErrorCodes: z.array(z.string().min(1).max(256)).optional()
  })
  .strict()
  .superRefine((policy, context) => {
    if (policy.maxDelayMs !== undefined && policy.maxDelayMs < policy.delayMs) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["maxDelayMs"],
        message: "maxDelayMs cannot be lower than delayMs"
      });
    }

    if (policy.retryableErrorCodes !== undefined && hasDuplicates(policy.retryableErrorCodes)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["retryableErrorCodes"],
        message: "retryableErrorCodes cannot contain duplicates"
      });
    }
  });

export type RetryPolicy = z.infer<typeof retryPolicySchema>;

const terminalTaskStatuses = new Set<TaskStatus>(["succeeded", "failed", "cancelled", "skipped"]);

export const taskNodeSchema = z
  .object({
    taskNodeId: taskNodeIdSchema,
    workflowRunId: workflowRunIdSchema,
    projectId: projectIdSchema,
    taskType: z.string().min(1).max(256),
    taskVersion: z.string().min(1).max(100),
    status: taskStatusSchema,
    dependencies: z.array(taskNodeIdSchema).default([]),
    input: jsonObjectSchema.default({}),
    output: jsonObjectSchema.optional(),
    inputAssetIds: z.array(assetIdSchema).default([]),
    outputAssetIds: z.array(assetIdSchema).default([]),
    idempotencyKey: z.string().min(1).max(512),
    retryPolicy: retryPolicySchema.default({}),
    timeoutMs: z.number().int().positive().optional(),
    attempts: z.array(taskAttemptSchema).default([]),
    checkpoints: z.array(taskCheckpointSchema).default([]),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
    startedAt: timestampSchema.optional(),
    completedAt: timestampSchema.optional()
  })
  .strict()
  .superRefine((task, context) => {
    if (task.dependencies.includes(task.taskNodeId)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["dependencies"],
        message: "A task node cannot depend on itself"
      });
    }

    for (const [path, values] of [
      ["dependencies", task.dependencies],
      ["inputAssetIds", task.inputAssetIds],
      ["outputAssetIds", task.outputAssetIds]
    ] as const) {
      if (hasDuplicates(values)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: [path],
          message: `${path} cannot contain duplicates`
        });
      }
    }

    if (!isAfterOrEqual(task.createdAt, task.updatedAt)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["updatedAt"],
        message: "updatedAt cannot be earlier than createdAt"
      });
    }

    if (task.startedAt !== undefined && !isAfterOrEqual(task.createdAt, task.startedAt)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["startedAt"],
        message: "startedAt cannot be earlier than createdAt"
      });
    }

    if (task.completedAt !== undefined) {
      const lowerBound = task.startedAt ?? task.createdAt;
      if (!isAfterOrEqual(lowerBound, task.completedAt)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["completedAt"],
          message: "completedAt cannot be earlier than the task start"
        });
      }
    }

    const isTerminal = terminalTaskStatuses.has(task.status);
    if (isTerminal !== (task.completedAt !== undefined)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["completedAt"],
        message: isTerminal ? "A terminal task requires completedAt" : "A non-terminal task cannot have completedAt"
      });
    }

    if (task.status === "running" && task.startedAt === undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["startedAt"],
        message: "A running task requires startedAt"
      });
    }

    if ((task.status === "pending" || task.status === "ready" || task.status === "skipped") && task.attempts.length > 0) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["attempts"],
        message: `${task.status} tasks cannot contain attempts`
      });
    }

    if (task.attempts.length > task.retryPolicy.maxAttempts) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["attempts"],
        message: "Attempt count exceeds retryPolicy.maxAttempts"
      });
    }

    const attemptIds = task.attempts.map((attempt) => attempt.attemptId);
    if (hasDuplicates(attemptIds)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["attempts"],
        message: "Attempt IDs must be unique"
      });
    }

    task.attempts.forEach((attempt, index) => {
      if (attempt.taskNodeId !== task.taskNodeId) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["attempts", index, "taskNodeId"],
          message: "Attempt belongs to a different task node"
        });
      }

      if (attempt.attemptNumber !== index + 1) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["attempts", index, "attemptNumber"],
          message: "Attempts must use contiguous, ordered attempt numbers"
        });
      }
    });

    const latestAttempt = task.attempts.at(-1);
    if (task.status === "running" && latestAttempt?.status !== "running") {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["attempts"],
        message: "A running task requires a current running attempt"
      });
    }

    if (task.status === "succeeded" && latestAttempt?.status !== "succeeded") {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["attempts"],
        message: "A succeeded task requires a final succeeded attempt"
      });
    }

    if (task.status === "failed" && latestAttempt?.status !== "failed") {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["attempts"],
        message: "A failed task requires a final failed attempt"
      });
    }

    const checkpointIds = task.checkpoints.map((checkpoint) => checkpoint.checkpointId);
    const checkpointSequences = task.checkpoints.map((checkpoint) => String(checkpoint.sequence));
    if (hasDuplicates(checkpointIds) || hasDuplicates(checkpointSequences)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["checkpoints"],
        message: "Checkpoint IDs and sequence numbers must be unique"
      });
    }

    task.checkpoints.forEach((checkpoint, index) => {
      if (checkpoint.taskNodeId !== task.taskNodeId) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["checkpoints", index, "taskNodeId"],
          message: "Checkpoint belongs to a different task node"
        });
      }

      const attempt = task.attempts.find((candidate) => candidate.attemptId === checkpoint.attemptId);
      if (attempt === undefined) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["checkpoints", index, "attemptId"],
          message: "Checkpoint references an unknown attempt"
        });
      } else if (!attempt.checkpointIds.includes(checkpoint.checkpointId)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["attempts"],
          message: "Checkpoint must also be listed by its attempt"
        });
      }
    });
  });

export type TaskNode = z.infer<typeof taskNodeSchema>;
