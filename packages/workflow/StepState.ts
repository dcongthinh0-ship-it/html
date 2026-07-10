import type { StepName, WorkflowState } from "@hot-explainer/shared";

export function markStepRunning(state: WorkflowState, step: StepName): WorkflowState {
  return {
    ...state,
    [step]: {
      ...state[step],
      status: "running",
      started_at: new Date().toISOString(),
      error: undefined
    }
  };
}

export function markStepSuccess(state: WorkflowState, step: StepName, startedAt: number, outputFiles?: string[]): WorkflowState {
  return {
    ...state,
    [step]: {
      ...state[step],
      status: "success",
      output_files: outputFiles ?? state[step].output_files,
      finished_at: new Date().toISOString(),
      duration_ms: Date.now() - startedAt,
      error: undefined
    }
  };
}

export function markStepFailed(state: WorkflowState, step: StepName, error: unknown, startedAt: number): WorkflowState {
  const message = error instanceof Error ? error.message : String(error);
  return {
    ...state,
    [step]: {
      ...state[step],
      status: "failed",
      finished_at: new Date().toISOString(),
      duration_ms: Date.now() - startedAt,
      error: message.length <= 2_000 ? message : `…${message.slice(-1_999)}`
    }
  };
}
