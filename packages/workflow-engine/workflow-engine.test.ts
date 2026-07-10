import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { JsonObject, ProjectId, TaskNodeId, WorkflowRunId } from "@hot-explainer/domain";
import {
  InMemoryWorkflowRepository,
  WorkflowDefinitionError,
  WorkflowHandlerRegistry,
  WorkflowRegistry,
  WorkflowRunner,
  validateWorkflowDefinition,
  type WorkflowDefinitionInput,
  type WorkflowNodeHandler
} from "./index";

const projectId = "project-1" as ProjectId;

function definition(nodes: WorkflowDefinitionInput["nodes"]): WorkflowDefinitionInput {
  return {
    schemaVersion: "1",
    workflowId: "test-workflow",
    version: "1.0.0",
    nodes
  };
}

function node(taskNodeId: string, dependencies: string[] = [], extra: Partial<WorkflowDefinitionInput["nodes"][number]> = {}) {
  return {
    taskNodeId,
    taskType: taskNodeId,
    taskVersion: "1.0.0",
    dependencies,
    ...extra
  };
}

function handlers(entries: Record<string, WorkflowNodeHandler>) {
  const registry = new WorkflowHandlerRegistry();
  for (const [taskType, handler] of Object.entries(entries)) {
    registry.register(taskType, "1.0.0", handler);
  }
  return registry;
}

describe("workflow definitions", () => {
  test("reject duplicate node ids, unknown dependencies, and cycles", () => {
    assert.throws(
      () => validateWorkflowDefinition(definition([node("a"), node("a")])),
      (error: unknown) => error instanceof WorkflowDefinitionError && error.issues.some((issue) => issue.code === "duplicate_node")
    );

    assert.throws(
      () => validateWorkflowDefinition(definition([node("a", ["missing"])])),
      (error: unknown) => error instanceof WorkflowDefinitionError && error.issues.some((issue) => issue.code === "unknown_dependency")
    );

    assert.throws(
      () => validateWorkflowDefinition(definition([node("a", ["b"]), node("b", ["a"])])),
      (error: unknown) => error instanceof WorkflowDefinitionError && error.issues.some((issue) => issue.code === "cycle")
    );
  });

  test("registers exact versions and resolves latest semantic version", () => {
    const registry = new WorkflowRegistry();
    registry.register({ ...definition([node("old")]), version: "1.2.0" });
    registry.register({ ...definition([node("new")]), version: "1.10.0" });

    assert.equal(registry.resolve("test-workflow").version, "1.10.0");
    assert.equal(registry.resolve("test-workflow", "1.2.0").nodes[0]?.taskNodeId, "old");
    assert.throws(() => registry.register({ ...definition([node("again")]), version: "1.2.0" }));
  });
});

describe("WorkflowRunner", () => {
  test("runs nodes after their dependencies in deterministic order", async () => {
    const events: string[] = [];
    const runner = new WorkflowRunner({
      repository: new InMemoryWorkflowRepository(),
      handlers: handlers({
        a: async () => { events.push("a"); return { value: 1 }; },
        b: async ({ dependencyOutputs }) => {
          events.push(`b:${String(dependencyOutputs.a?.value)}`);
          return { value: 2 };
        },
        c: async () => { events.push("c"); return { value: 3 }; }
      }),
      maxConcurrency: 1
    });

    const snapshot = await runner.start({
      definition: definition([node("a"), node("b", ["a"]), node("c", ["b"])]),
      workflowRunId: "run-order",
      projectId
    });

    assert.equal(snapshot.status, "succeeded");
    assert.deepEqual(events, ["a", "b:1", "c"]);
    assert.deepEqual(snapshot.nodes.map((item) => item.status), ["succeeded", "succeeded", "succeeded"]);
  });

  test("fills a free concurrency slot as soon as a dependent node becomes ready", async () => {
    let releaseB!: () => void;
    const bGate = new Promise<void>((resolve) => { releaseB = resolve; });
    let active = 0;
    let peak = 0;
    const enter = () => { active += 1; peak = Math.max(peak, active); };
    const leave = () => { active -= 1; };

    const runner = new WorkflowRunner({
      repository: new InMemoryWorkflowRepository(),
      handlers: handlers({
        a: async () => { enter(); await Promise.resolve(); leave(); return {}; },
        b: async () => { enter(); await bGate; leave(); return {}; },
        c: async () => { enter(); releaseB(); leave(); return {}; }
      }),
      maxConcurrency: 2
    });

    const snapshot = await runner.start({
      definition: definition([node("a"), node("b"), node("c", ["a"])]),
      workflowRunId: "run-parallel",
      projectId
    });

    assert.equal(snapshot.status, "succeeded");
    assert.equal(peak, 2);
  });

  test("retries retryable failures and records attempts and a failure checkpoint", async () => {
    let calls = 0;
    const runner = new WorkflowRunner({
      repository: new InMemoryWorkflowRepository(),
      handlers: handlers({
        flaky: async () => {
          calls += 1;
          if (calls === 1) throw new Error("temporary");
          return { recovered: true };
        }
      })
    });

    const snapshot = await runner.start({
      definition: definition([node("flaky", [], { retryPolicy: { maxAttempts: 2, strategy: "immediate", delayMs: 0 } })]),
      workflowRunId: "run-retry",
      projectId
    });
    const task = snapshot.nodes[0]!;

    assert.equal(snapshot.status, "succeeded");
    assert.equal(calls, 2);
    assert.deepEqual(task.attempts.map((attempt) => attempt.status), ["failed", "succeeded"]);
    assert.equal(task.checkpoints[0]?.reason, "failure");
  });

  test("keeps locked nodes dormant until unlock and resume", async () => {
    let calls = 0;
    const repository = new InMemoryWorkflowRepository();
    const runner = new WorkflowRunner({
      repository,
      handlers: handlers({ locked: async () => { calls += 1; return {}; } })
    });

    const paused = await runner.start({
      definition: definition([node("locked", [], { locked: true })]),
      workflowRunId: "run-lock",
      projectId
    });
    assert.equal(paused.status, "paused");
    assert.equal(paused.nodes[0]?.status, "waiting");
    assert.equal(calls, 0);

    await runner.unlockNode("run-lock" as WorkflowRunId, "locked" as TaskNodeId);
    const completed = await runner.resume("run-lock" as WorkflowRunId);
    assert.equal(completed.status, "succeeded");
    assert.equal(calls, 1);
  });

  test("cancels active handlers and all unfinished nodes", async () => {
    let started!: () => void;
    const didStart = new Promise<void>((resolve) => { started = resolve; });
    const repository = new InMemoryWorkflowRepository();
    const runner = new WorkflowRunner({
      repository,
      handlers: handlers({
        slow: async ({ signal }) => {
          started();
          await new Promise<void>((_resolve, reject) => {
            signal.addEventListener("abort", () => reject(signal.reason), { once: true });
          });
          return {};
        },
        after: async () => ({})
      })
    });

    const running = runner.start({
      definition: definition([node("slow"), node("after", ["slow"])]),
      workflowRunId: "run-cancel",
      projectId
    });
    await didStart;
    await runner.cancel("run-cancel" as WorkflowRunId);
    const snapshot = await running;

    assert.equal(snapshot.status, "cancelled");
    assert.deepEqual(snapshot.nodes.map((item) => item.status), ["cancelled", "cancelled"]);
  });

  test("pauses after active work settles and resumes without repeating completed work", async () => {
    let started!: () => void;
    let release!: () => void;
    const didStart = new Promise<void>((resolve) => { started = resolve; });
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const calls: string[] = [];
    const runner = new WorkflowRunner({
      repository: new InMemoryWorkflowRepository(),
      handlers: handlers({
        first: async () => { calls.push("first"); started(); await gate; return {}; },
        second: async () => { calls.push("second"); return {}; }
      }),
      maxConcurrency: 1
    });
    const workflowRunId = "run-pause" as WorkflowRunId;
    const running = runner.start({
      definition: definition([node("first"), node("second", ["first"])]),
      workflowRunId,
      projectId
    });
    await didStart;
    await runner.pause(workflowRunId);
    release();

    const paused = await running;
    assert.equal(paused.status, "paused");
    assert.deepEqual(calls, ["first"]);
    const completed = await runner.resume(workflowRunId);
    assert.equal(completed.status, "succeeded");
    assert.deepEqual(calls, ["first", "second"]);
  });

  test("coalesces concurrent starts so a node lease is executed only once", async () => {
    let calls = 0;
    const runner = new WorkflowRunner({
      repository: new InMemoryWorkflowRepository(),
      handlers: handlers({ once: async () => { calls += 1; await Promise.resolve(); return {}; } })
    });
    const input = {
      definition: definition([node("once")]),
      workflowRunId: "run-once",
      projectId
    };
    const [left, right] = await Promise.all([runner.start(input), runner.start(input)]);
    assert.equal(left.status, "succeeded");
    assert.equal(right.status, "succeeded");
    assert.equal(calls, 1);
  });

  test("resumes an interrupted node from an idempotent output without executing it again", async () => {
    let calls = 0;
    const repository = new InMemoryWorkflowRepository();
    const runner = new WorkflowRunner({
      repository,
      handlers: handlers({ work: async () => { calls += 1; return { shouldNotRun: true }; } })
    });
    const workflowRunId = "run-resume" as WorkflowRunId;
    await runner.initialize({
      definition: definition([node("work", [], { idempotencyKey: "stable-work" })]),
      workflowRunId,
      projectId
    });

    await repository.updateSnapshot(workflowRunId, (current) => {
      const now = current.updatedAt;
      const task = current.nodes[0]!;
      return {
        ...current,
        status: "running",
        nodes: [{
          ...task,
          status: "running",
          startedAt: now,
          updatedAt: now,
          attempts: [{
            attemptId: "attempt.resume.1" as never,
            taskNodeId: task.taskNodeId,
            attemptNumber: 1,
            status: "running",
            startedAt: now,
            checkpointIds: []
          }]
        }]
      };
    });
    await repository.putIdempotentOutput({
      projectId,
      idempotencyKey: "stable-work",
      output: { restored: true },
      outputAssetIds: [],
      createdAt: new Date(0).toISOString()
    });

    const snapshot = await runner.resume(workflowRunId);
    assert.equal(snapshot.status, "succeeded");
    assert.equal(calls, 0);
    assert.deepEqual(snapshot.nodes[0]?.output, { restored: true });
    assert.equal(snapshot.nodes[0]?.attempts[0]?.status, "succeeded");
  });

  test("persists handler checkpoints through the repository", async () => {
    const repository = new InMemoryWorkflowRepository();
    const runner = new WorkflowRunner({
      repository,
      handlers: handlers({
        checkpointed: async ({ checkpoint }) => {
          await checkpoint({ page: 2 } as JsonObject, { resumeToken: "page-2" });
          return {};
        }
      })
    });
    const snapshot = await runner.start({
      definition: definition([node("checkpointed")]),
      workflowRunId: "run-checkpoint",
      projectId
    });

    assert.equal(snapshot.nodes[0]?.checkpoints[0]?.resumeToken, "page-2");
    assert.equal((await repository.getSnapshot("run-checkpoint" as WorkflowRunId))?.nodes[0]?.checkpoints.length, 1);
  });
});
