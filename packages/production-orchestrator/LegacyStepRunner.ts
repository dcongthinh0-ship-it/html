import type { StepName, WorkflowState } from "@hot-explainer/shared";

/** Structural adapter implemented by the existing packages/workflow WorkflowRunner. */
export interface LegacyStepRunner {
  runStep(projectId: string, step: StepName): Promise<WorkflowState>;
}

export const LEGACY_STEPS_BY_TASK_NODE = {
  "research.scout": ["discovery"],
  "insight.strategy": ["research", "insight"],
  "script.write": ["script"],
  "visual.storyboard": ["storyboard"],
  "visual.asset-plan": ["animation", "remotion-code"],
  "media.voice-synthesize": ["voice"],
  "media.render-compose": ["render"],
  "quality.director": ["quality"]
} as const satisfies Record<string, readonly StepName[]>;

export function legacyStepsForTaskNode(taskNodeId: string): readonly StepName[] {
  return LEGACY_STEPS_BY_TASK_NODE[taskNodeId as keyof typeof LEGACY_STEPS_BY_TASK_NODE] ?? [];
}
