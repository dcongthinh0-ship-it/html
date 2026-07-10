import { createHash } from "node:crypto";
import path from "node:path";
import {
  projectIdSchema,
  workflowRunIdSchema,
  type JsonObject,
  type ProjectId,
  type WorkflowRunId
} from "@hot-explainer/domain";
import type { StepName, WorkflowState } from "@hot-explainer/shared";
import {
  createDefaultLandscapeWorkflowDefinition,
  type DefaultLandscapeWorkflowOptions
} from "@hot-explainer/workflow-definitions";
import {
  FileWorkflowRepository,
  WorkflowHandlerRegistry,
  WorkflowRunner,
  WorkflowTaskError,
  type FileWorkflowRepositoryOptions,
  type WorkflowDefinition,
  type WorkflowNodeContext,
  type WorkflowRepository,
  type WorkflowSnapshot
} from "@hot-explainer/workflow-engine";
import { legacyStepsForTaskNode, type LegacyStepRunner } from "./LegacyStepRunner";

const LEGACY_STEP_FAILURE_CODE = "LEGACY_STEP_FAILED";
const LEGACY_STEP_INCOMPLETE_CODE = "LEGACY_STEP_INCOMPLETE";

export interface DirectorOrchestratorOptions {
  legacyRunner: LegacyStepRunner;
  repository?: WorkflowRepository;
  repositoryRoot?: string;
  repositoryOptions?: FileWorkflowRepositoryOptions;
  definition?: WorkflowDefinition;
  workflowOptions?: DefaultLandscapeWorkflowOptions;
  maxConcurrency?: number;
  ownerId?: string;
}

export interface DirectorStartInput {
  projectId: string;
  workflowRunId?: string;
  signal?: AbortSignal;
}

export interface DirectorResumeInput {
  workflowRunId: string;
  signal?: AbortSignal;
}

/** Stable, opaque and ASCII-only even when a project identifier contains CJK. */
export function createDirectorWorkflowRunId(projectId: string): WorkflowRunId {
  const safeProjectId = projectIdSchema.parse(projectId);
  const digest = createHash("sha256").update(safeProjectId, "utf8").digest("hex").slice(0, 32);
  return workflowRunIdSchema.parse(`director-${digest}`);
}

/**
 * Runs the new Director DAG while delegating current production work to the
 * established step runner. Nodes without a production executor emit an audit
 * envelope only; they never invent facts or claim an external action occurred.
 */
export class DirectorOrchestrator {
  readonly definition: WorkflowDefinition;
  private readonly repository: WorkflowRepository;
  private readonly runner: WorkflowRunner;
  private readonly legacyRunner: LegacyStepRunner;

  constructor(options: DirectorOrchestratorOptions) {
    this.legacyRunner = options.legacyRunner;
    this.repository = options.repository ?? new FileWorkflowRepository(
      options.repositoryRoot ?? path.resolve(process.cwd(), "storage", "director-workflows"),
      options.repositoryOptions
    );
    this.definition = options.definition ?? createDefaultLandscapeWorkflowDefinition(options.workflowOptions);
    const handlers = new WorkflowHandlerRegistry()
      .register("agent.execute", "1.0.0", (context) => this.executeNode(context))
      .register("tool.execute", "1.0.0", (context) => this.executeNode(context));
    this.runner = new WorkflowRunner({
      repository: this.repository,
      handlers,
      maxConcurrency: options.maxConcurrency,
      ownerId: options.ownerId
    });
  }

  start(projectId: string, signal?: AbortSignal): Promise<WorkflowSnapshot>;
  start(input: DirectorStartInput): Promise<WorkflowSnapshot>;
  start(projectOrInput: string | DirectorStartInput, signal?: AbortSignal): Promise<WorkflowSnapshot> {
    const input = typeof projectOrInput === "string"
      ? { projectId: projectOrInput, signal }
      : projectOrInput;
    const projectId = projectIdSchema.parse(input.projectId);
    const workflowRunId = input.workflowRunId === undefined
      ? createDirectorWorkflowRunId(projectId)
      : workflowRunIdSchema.parse(input.workflowRunId);
    return this.runner.start({
      definition: this.definition,
      workflowRunId,
      projectId,
      signal: input.signal
    });
  }

  pause(workflowRunId: string): Promise<WorkflowSnapshot> {
    return this.runner.pause(workflowRunIdSchema.parse(workflowRunId));
  }

  resume(workflowRunId: string, signal?: AbortSignal): Promise<WorkflowSnapshot>;
  resume(input: DirectorResumeInput): Promise<WorkflowSnapshot>;
  resume(runOrInput: string | DirectorResumeInput, signal?: AbortSignal): Promise<WorkflowSnapshot> {
    const input = typeof runOrInput === "string"
      ? { workflowRunId: runOrInput, signal }
      : runOrInput;
    return this.runner.resume(workflowRunIdSchema.parse(input.workflowRunId), input.signal);
  }

  cancel(workflowRunId: string): Promise<WorkflowSnapshot> {
    return this.runner.cancel(workflowRunIdSchema.parse(workflowRunId));
  }

  getSnapshot(workflowRunId: string): Promise<WorkflowSnapshot | undefined> {
    return this.repository.getSnapshot(workflowRunIdSchema.parse(workflowRunId));
  }

  private async executeNode(context: WorkflowNodeContext): Promise<JsonObject> {
    const steps = legacyStepsForTaskNode(context.node.taskNodeId);
    if (steps.length === 0) return this.passThroughAudit(context);

    const results: JsonObject[] = [];
    for (const step of steps) {
      if (context.signal.aborted) throw context.signal.reason;
      const state = await this.legacyRunner.runStep(context.projectId, step);
      results.push(this.requireSuccessfulStep(context.projectId, step, state));
    }

    return {
      execution: "legacy-step-adapter",
      taskNodeId: context.node.taskNodeId,
      externalFactsProducedByAdapter: false,
      legacySteps: results
    };
  }

  private requireSuccessfulStep(projectId: ProjectId, step: StepName, state: WorkflowState): JsonObject {
    const result = state[step];
    if (result?.status === "failed") {
      throw new WorkflowTaskError(
        `Legacy step ${step} failed: ${result.error ?? "unknown error"}`,
        LEGACY_STEP_FAILURE_CODE,
        false,
        { projectId, step, status: result.status, error: result.error ?? "unknown error" }
      );
    }
    if (result?.status !== "success") {
      throw new WorkflowTaskError(
        `Legacy step ${step} did not complete successfully (status: ${result?.status ?? "missing"})`,
        LEGACY_STEP_INCOMPLETE_CODE,
        false,
        { projectId, step, status: result?.status ?? "missing" }
      );
    }
    return {
      step,
      status: result.status,
      outputFiles: [...result.output_files]
    };
  }

  private passThroughAudit(context: WorkflowNodeContext): JsonObject {
    const dependencyNodeIds = [...context.node.dependencies];
    const fingerprint = createHash("sha256")
      .update(JSON.stringify({ input: context.node.input, dependencyNodeIds }), "utf8")
      .digest("hex");
    return {
      execution: "deterministic-pass-through",
      taskNodeId: context.node.taskNodeId,
      taskType: context.node.taskType,
      dependencyNodeIds,
      inputFingerprint: fingerprint,
      externalActionPerformed: false,
      externalFactsProduced: false
    };
  }
}
