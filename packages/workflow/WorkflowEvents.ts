import type { StepName } from "@hot-explainer/shared";

export interface WorkflowEvent {
  projectId: string;
  step: StepName;
  status: "started" | "completed" | "failed" | "skipped";
  at: string;
  message?: string;
}
