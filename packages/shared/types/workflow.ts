export type StepStatus = "pending" | "running" | "success" | "failed" | "skipped" | "locked";

export const WORKFLOW_STEPS = [
  "intake",
  "discovery",
  "research",
  "insight",
  "script",
  "storyboard",
  "animation",
  "remotion-code",
  "voice",
  "render",
  "quality"
] as const;

export type StepName = (typeof WORKFLOW_STEPS)[number];

export interface StepState {
  status: StepStatus;
  locked: boolean;
  started_at?: string;
  finished_at?: string;
  duration_ms?: number;
  error?: string;
  output_files: string[];
}

export type WorkflowState = Record<StepName, StepState>;

export interface WorkflowLogEvent {
  project_id: string;
  step: StepName;
  level: "info" | "warn" | "error";
  message: string;
  at: string;
}
