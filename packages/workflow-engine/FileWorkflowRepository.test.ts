import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import type { ProjectId, TaskNodeId, WorkflowRunId } from "@hot-explainer/domain";
import {
  FileWorkflowRepository,
  workflowSnapshotSchema,
  type WorkflowSnapshot
} from "./index";

const projectId = "project-file-repository" as ProjectId;
const taskNodeId = "node-1" as TaskNodeId;

function makeSnapshot(workflowRunId: WorkflowRunId): WorkflowSnapshot {
  const now = new Date(0).toISOString();
  return workflowSnapshotSchema.parse({
    schemaVersion: "1",
    workflowRunId,
    projectId,
    definition: {
      schemaVersion: "1",
      workflowId: "file-repository-test",
      version: "1.0.0",
      nodes: [{
        taskNodeId,
        taskType: "test",
        taskVersion: "1.0.0"
      }]
    },
    status: "pending",
    nodes: [{
      taskNodeId,
      workflowRunId,
      projectId,
      taskType: "test",
      taskVersion: "1.0.0",
      status: "pending",
      input: { counter: 0 },
      idempotencyKey: `test:${workflowRunId}:${taskNodeId}`,
      createdAt: now,
      updatedAt: now
    }],
    revision: 0,
    createdAt: now,
    updatedAt: now
  });
}

async function withTemporaryRepository(
  operation: (rootDirectory: string, repository: FileWorkflowRepository) => Promise<void>
): Promise<void> {
  const rootDirectory = await mkdtemp(path.join(tmpdir(), "workflow-repository-"));
  try {
    await operation(rootDirectory, new FileWorkflowRepository(rootDirectory));
  } finally {
    await rm(rootDirectory, { recursive: true, force: true });
  }
}

describe("FileWorkflowRepository", () => {
  test("creates, gets, and updates a validated snapshot", async () => {
    await withTemporaryRepository(async (_rootDirectory, repository) => {
      const workflowRunId = "run-file-crud" as WorkflowRunId;
      assert.equal(await repository.getSnapshot(workflowRunId), undefined);

      await repository.createSnapshot(makeSnapshot(workflowRunId));
      const created = await repository.getSnapshot(workflowRunId);
      assert.equal(created?.revision, 0);
      assert.equal(created?.workflowRunId, workflowRunId);

      const updated = await repository.updateSnapshot(workflowRunId, (current) => ({
        ...current,
        status: "running"
      }));
      assert.equal(updated.status, "running");
      assert.equal(updated.revision, 1);
      assert.equal((await repository.getSnapshot(workflowRunId))?.status, "running");
      await assert.rejects(() => repository.createSnapshot(makeSnapshot(workflowRunId)), /already exists/u);
    });
  });

  test("serializes concurrent snapshot updates without losing revisions", async () => {
    await withTemporaryRepository(async (rootDirectory, repository) => {
      const workflowRunId = "run-file-concurrent" as WorkflowRunId;
      await repository.createSnapshot(makeSnapshot(workflowRunId));
      const otherInstance = new FileWorkflowRepository(rootDirectory);

      const updates = Array.from({ length: 30 }, (_, index) => {
        const target = index % 2 === 0 ? repository : otherInstance;
        return target.updateSnapshot(workflowRunId, (current) => {
          const counter = Number(current.nodes[0]?.input.counter ?? 0);
          return {
            ...current,
            nodes: current.nodes.map((node) => node.taskNodeId === taskNodeId
              ? { ...node, input: { ...node.input, counter: counter + 1 } }
              : node)
          };
        });
      });

      await Promise.all(updates);
      const persisted = await repository.getSnapshot(workflowRunId);
      assert.equal(persisted?.revision, 30);
      assert.equal(persisted?.nodes[0]?.input.counter, 30);
    });
  });

  test("persists idempotent outputs and enforces immutable output values", async () => {
    await withTemporaryRepository(async (rootDirectory, repository) => {
      const output = {
        projectId,
        idempotencyKey: "source/with/unsafe/path-like-segments",
        output: { result: "kept" },
        outputAssetIds: [],
        createdAt: new Date(0).toISOString()
      };
      await repository.putIdempotentOutput(output);

      const otherInstance = new FileWorkflowRepository(rootDirectory);
      assert.deepEqual(await otherInstance.getIdempotentOutput(projectId, output.idempotencyKey), output);
      await otherInstance.putIdempotentOutput(output);
      await assert.rejects(
        () => otherInstance.putIdempotentOutput({ ...output, output: { result: "changed" } }),
        /different output/u
      );
    });
  });

  test("uses exclusive node leases and releases only for the owning process", async () => {
    await withTemporaryRepository(async (rootDirectory, repository) => {
      const otherInstance = new FileWorkflowRepository(rootDirectory);
      const workflowRunId = "run-file-lease" as WorkflowRunId;

      assert.equal(await repository.tryAcquireNodeLease(workflowRunId, taskNodeId, "owner-a"), true);
      assert.equal(await otherInstance.tryAcquireNodeLease(workflowRunId, taskNodeId, "owner-b"), false);
      await otherInstance.releaseNodeLease(workflowRunId, taskNodeId, "owner-b");
      assert.equal(await otherInstance.tryAcquireNodeLease(workflowRunId, taskNodeId, "owner-b"), false);

      await repository.releaseNodeLease(workflowRunId, taskNodeId, "owner-a");
      assert.equal(await otherInstance.tryAcquireNodeLease(workflowRunId, taskNodeId, "owner-b"), true);
    });
  });

  test("recovers a stale lease when configured and can leave it untouched when disabled", async () => {
    await withTemporaryRepository(async (rootDirectory) => {
      let now = new Date("2026-01-01T00:00:00.000Z");
      const original = new FileWorkflowRepository(rootDirectory, {
        staleLeaseMs: 1_000,
        clock: () => now
      });
      const workflowRunId = "run-file-stale" as WorkflowRunId;
      assert.equal(await original.tryAcquireNodeLease(workflowRunId, taskNodeId, "old-owner"), true);

      now = new Date("2026-01-01T00:00:02.000Z");
      const recoveryDisabled = new FileWorkflowRepository(rootDirectory, {
        staleLeaseMs: 1_000,
        recoverStaleLeases: false,
        clock: () => now
      });
      assert.equal(await recoveryDisabled.tryAcquireNodeLease(workflowRunId, taskNodeId, "new-owner"), false);

      const recoveryEnabled = new FileWorkflowRepository(rootDirectory, {
        staleLeaseMs: 1_000,
        clock: () => now
      });
      assert.equal(await recoveryEnabled.tryAcquireNodeLease(workflowRunId, taskNodeId, "new-owner"), true);
      assert.equal(await original.tryAcquireNodeLease(workflowRunId, taskNodeId, "old-owner"), false);
    });
  });

  test("reads snapshots across instances and rejects traversal-shaped identifiers", async () => {
    await withTemporaryRepository(async (rootDirectory, repository) => {
      const workflowRunId = "run-file-cross-instance" as WorkflowRunId;
      await repository.createSnapshot(makeSnapshot(workflowRunId));
      const otherInstance = new FileWorkflowRepository({ rootDirectory });
      assert.deepEqual(await otherInstance.getSnapshot(workflowRunId), await repository.getSnapshot(workflowRunId));

      await assert.rejects(
        () => otherInstance.getSnapshot("../outside" as WorkflowRunId),
        /unsupported characters/u
      );
    });
  });
});
