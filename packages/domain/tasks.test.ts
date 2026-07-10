import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { taskAttemptSchema, taskNodeSchema } from "./index";

const createdAt = "2026-07-10T08:00:00Z";
const startedAt = "2026-07-10T08:00:01Z";
const completedAt = "2026-07-10T08:00:02Z";

function pendingTask(overrides: Record<string, unknown> = {}) {
  return {
    taskNodeId: "task-research",
    workflowRunId: "run-1",
    projectId: "project-1",
    taskType: "research.collect",
    taskVersion: "1.0.0",
    status: "pending",
    idempotencyKey: "run-1:research.collect:v1",
    createdAt,
    updatedAt: createdAt,
    ...overrides
  };
}

describe("TaskAttempt", () => {
  it("accepts a completed successful attempt", () => {
    assert.equal(
      taskAttemptSchema.safeParse({
        attemptId: "attempt-1",
        taskNodeId: "task-research",
        attemptNumber: 1,
        status: "succeeded",
        startedAt,
        completedAt,
        metrics: { durationMs: 1_000, costUsd: 0.002, inputTokens: 100, outputTokens: 50 }
      }).success,
      true
    );
  });

  it("requires terminal timestamps and failure details", () => {
    assert.equal(
      taskAttemptSchema.safeParse({
        attemptId: "attempt-1",
        taskNodeId: "task-research",
        attemptNumber: 1,
        status: "failed",
        startedAt
      }).success,
      false
    );

    assert.equal(
      taskAttemptSchema.safeParse({
        attemptId: "attempt-1",
        taskNodeId: "task-research",
        attemptNumber: 1,
        status: "running",
        startedAt,
        completedAt
      }).success,
      false
    );
  });
});

describe("TaskNode", () => {
  it("normalizes a pending task with safe defaults", () => {
    const task = taskNodeSchema.parse(pendingTask());

    assert.deepEqual(task.dependencies, []);
    assert.deepEqual(task.input, {});
    assert.deepEqual(task.attempts, []);
    assert.deepEqual(task.checkpoints, []);
    assert.equal(task.retryPolicy.maxAttempts, 1);
  });

  it("accepts a running task with a current attempt", () => {
    const result = taskNodeSchema.safeParse(
      pendingTask({
        status: "running",
        startedAt,
        updatedAt: startedAt,
        retryPolicy: { maxAttempts: 2 },
        attempts: [
          {
            attemptId: "attempt-1",
            taskNodeId: "task-research",
            attemptNumber: 1,
            status: "running",
            startedAt
          }
        ]
      })
    );

    assert.equal(result.success, true);
  });

  it("accepts a succeeded task with linked checkpoint metadata", () => {
    const result = taskNodeSchema.safeParse(
      pendingTask({
        status: "succeeded",
        startedAt,
        completedAt,
        updatedAt: completedAt,
        outputAssetIds: ["asset-research-1"],
        attempts: [
          {
            attemptId: "attempt-1",
            taskNodeId: "task-research",
            attemptNumber: 1,
            status: "succeeded",
            startedAt,
            completedAt,
            checkpointIds: ["checkpoint-1"]
          }
        ],
        checkpoints: [
          {
            checkpointId: "checkpoint-1",
            taskNodeId: "task-research",
            attemptId: "attempt-1",
            sequence: 1,
            createdAt: completedAt,
            reason: "nodeBoundary",
            state: { cursor: 12 },
            outputAssetIds: ["asset-research-1"]
          }
        ]
      })
    );

    assert.equal(result.success, true);
  });

  it("rejects self-dependencies and duplicate dependencies", () => {
    assert.equal(
      taskNodeSchema.safeParse(pendingTask({ dependencies: ["task-research"] })).success,
      false
    );
    assert.equal(
      taskNodeSchema.safeParse(pendingTask({ dependencies: ["task-intake", "task-intake"] })).success,
      false
    );
  });

  it("rejects task status that disagrees with its attempts", () => {
    const result = taskNodeSchema.safeParse(
      pendingTask({
        status: "succeeded",
        startedAt,
        completedAt,
        updatedAt: completedAt,
        attempts: [
          {
            attemptId: "attempt-1",
            taskNodeId: "task-research",
            attemptNumber: 1,
            status: "failed",
            startedAt,
            completedAt,
            error: { message: "upstream unavailable" }
          }
        ]
      })
    );

    assert.equal(result.success, false);
  });

  it("rejects attempts beyond the retry budget and non-contiguous numbering", () => {
    const attempts = [
      {
        attemptId: "attempt-1",
        taskNodeId: "task-research",
        attemptNumber: 1,
        status: "failed",
        startedAt,
        completedAt,
        error: { message: "first failure", retryable: true }
      },
      {
        attemptId: "attempt-2",
        taskNodeId: "task-research",
        attemptNumber: 3,
        status: "running",
        startedAt: completedAt
      }
    ];

    const result = taskNodeSchema.safeParse(
      pendingTask({
        status: "running",
        startedAt,
        updatedAt: completedAt,
        retryPolicy: { maxAttempts: 1 },
        attempts
      })
    );

    assert.equal(result.success, false);
  });

  it("rejects checkpoints owned by another node or unknown attempt", () => {
    const result = taskNodeSchema.safeParse(
      pendingTask({
        status: "running",
        startedAt,
        updatedAt: startedAt,
        attempts: [
          {
            attemptId: "attempt-1",
            taskNodeId: "task-research",
            attemptNumber: 1,
            status: "running",
            startedAt,
            checkpointIds: ["checkpoint-1"]
          }
        ],
        checkpoints: [
          {
            checkpointId: "checkpoint-1",
            taskNodeId: "task-other",
            attemptId: "attempt-missing",
            sequence: 1,
            createdAt: startedAt
          }
        ]
      })
    );

    assert.equal(result.success, false);
  });
});
