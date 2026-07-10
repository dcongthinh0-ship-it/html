import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import {
  WORKFLOW_STEPS,
  type StepName,
  type WorkflowState
} from "@hot-explainer/shared";
import {
  DirectorOrchestrator,
  createDirectorWorkflowRunId,
  type LegacyStepRunner
} from "./index";

function initialState(): WorkflowState {
  return Object.fromEntries(WORKFLOW_STEPS.map((step) => [step, {
    status: step === "intake" ? "success" : "pending",
    locked: false,
    output_files: []
  }])) as unknown as WorkflowState;
}

class FakeLegacyRunner implements LegacyStepRunner {
  readonly calls: StepName[] = [];
  private state = initialState();

  constructor(
    private readonly failedStep?: StepName,
    private readonly beforeStep?: (step: StepName) => Promise<void>
  ) {}

  async runStep(_projectId: string, step: StepName): Promise<WorkflowState> {
    this.calls.push(step);
    await this.beforeStep?.(step);
    this.state = {
      ...this.state,
      [step]: {
        ...this.state[step],
        status: step === this.failedStep ? "failed" : "success",
        error: step === this.failedStep ? "fake failure" : undefined,
        output_files: [`output/${step}.json`]
      }
    };
    return structuredClone(this.state);
  }
}

async function withTemporaryRoot(operation: (rootDirectory: string) => Promise<void>): Promise<void> {
  const rootDirectory = await mkdtemp(path.join(tmpdir(), "director-orchestrator-"));
  try {
    await operation(rootDirectory);
  } finally {
    await rm(rootDirectory, { recursive: true, force: true });
  }
}

function assertBefore(calls: readonly StepName[], earlier: StepName, later: StepName): void {
  assert.ok(calls.indexOf(earlier) >= 0, `${earlier} was not called`);
  assert.ok(calls.indexOf(later) >= 0, `${later} was not called`);
  assert.ok(calls.indexOf(earlier) < calls.indexOf(later), `${earlier} must run before ${later}`);
}

describe("DirectorOrchestrator", () => {
  test("runs the Director graph through every production step and persists it across instances", async () => {
    await withTemporaryRoot(async (repositoryRoot) => {
      const legacyRunner = new FakeLegacyRunner();
      const projectId = "中文视频项目-001";
      const orchestrator = new DirectorOrchestrator({ legacyRunner, repositoryRoot });
      const snapshot = await orchestrator.start(projectId);

      assert.equal(snapshot.status, "succeeded");
      assert.match(snapshot.workflowRunId, /^[A-Za-z0-9._:-]+$/u);
      assert.equal(snapshot.workflowRunId, createDirectorWorkflowRunId(projectId));
      assert.ok(snapshot.nodes.every((node) => node.status === "succeeded"));
      assert.deepEqual([...legacyRunner.calls].sort(), WORKFLOW_STEPS.filter((step) => step !== "intake").sort());
      assert.equal(new Set(legacyRunner.calls).size, legacyRunner.calls.length);

      assertBefore(legacyRunner.calls, "discovery", "research");
      assertBefore(legacyRunner.calls, "research", "insight");
      assertBefore(legacyRunner.calls, "insight", "script");
      assertBefore(legacyRunner.calls, "script", "storyboard");
      assertBefore(legacyRunner.calls, "storyboard", "animation");
      assertBefore(legacyRunner.calls, "animation", "remotion-code");
      assertBefore(legacyRunner.calls, "remotion-code", "render");
      assertBefore(legacyRunner.calls, "voice", "render");
      assertBefore(legacyRunner.calls, "render", "quality");

      const directorOutput = snapshot.nodes.find((node) => node.taskNodeId === "director.plan")?.output;
      assert.equal(directorOutput?.execution, "deterministic-pass-through");
      assert.equal(directorOutput?.externalFactsProduced, false);

      const otherInstance = new DirectorOrchestrator({
        legacyRunner: new FakeLegacyRunner(),
        repositoryRoot
      });
      assert.deepEqual(await otherInstance.getSnapshot(snapshot.workflowRunId), snapshot);
    });
  });

  test("turns a failed legacy step into a non-retryable workflow task failure", async () => {
    await withTemporaryRoot(async (repositoryRoot) => {
      const legacyRunner = new FakeLegacyRunner("script");
      const orchestrator = new DirectorOrchestrator({ legacyRunner, repositoryRoot });
      const snapshot = await orchestrator.start("failure-project");

      assert.equal(snapshot.status, "failed");
      const writer = snapshot.nodes.find((node) => node.taskNodeId === "script.write");
      assert.equal(writer?.status, "failed");
      assert.equal(writer?.attempts.length, 1);
      assert.equal(writer?.attempts[0]?.error?.code, "LEGACY_STEP_FAILED");
      assert.equal(writer?.attempts[0]?.error?.retryable, false);
      assert.ok(!legacyRunner.calls.includes("storyboard"));
      assert.ok(!legacyRunner.calls.includes("render"));
    });
  });

  test("pauses after active legacy work settles and resumes from the persisted snapshot", async () => {
    await withTemporaryRoot(async (repositoryRoot) => {
      let started!: () => void;
      let release!: () => void;
      const didStart = new Promise<void>((resolve) => { started = resolve; });
      const gate = new Promise<void>((resolve) => { release = resolve; });
      const legacyRunner = new FakeLegacyRunner(undefined, async (step) => {
        if (step === "discovery") {
          started();
          await gate;
        }
      });
      const orchestrator = new DirectorOrchestrator({ legacyRunner, repositoryRoot });
      const workflowRunId = createDirectorWorkflowRunId("pause-project");
      const running = orchestrator.start("pause-project");
      await didStart;
      const pauseRequested = await orchestrator.pause(workflowRunId);
      assert.equal(pauseRequested.pauseRequested, true);
      release();

      const paused = await running;
      assert.equal(paused.status, "paused");
      const completed = await orchestrator.resume(workflowRunId);
      assert.equal(completed.status, "succeeded");
      assert.equal(legacyRunner.calls.filter((step) => step === "discovery").length, 1);
    });
  });

  test("cancels an active Director run and persists the cancelled snapshot", async () => {
    await withTemporaryRoot(async (repositoryRoot) => {
      let started!: () => void;
      let release!: () => void;
      const didStart = new Promise<void>((resolve) => { started = resolve; });
      const gate = new Promise<void>((resolve) => { release = resolve; });
      const legacyRunner = new FakeLegacyRunner(undefined, async (step) => {
        if (step === "discovery") {
          started();
          await gate;
        }
      });
      const orchestrator = new DirectorOrchestrator({ legacyRunner, repositoryRoot });
      const workflowRunId = createDirectorWorkflowRunId("cancel-project");
      const running = orchestrator.start("cancel-project");
      await didStart;
      const cancellationRequested = await orchestrator.cancel(workflowRunId);
      assert.equal(cancellationRequested.cancelRequested, true);

      const cancelled = await running;
      assert.equal(cancelled.status, "cancelled");
      assert.ok(cancelled.nodes.every((node) => ["succeeded", "cancelled"].includes(node.status)));
      assert.equal((await orchestrator.getSnapshot(workflowRunId))?.status, "cancelled");
      release();
    });
  });
});
