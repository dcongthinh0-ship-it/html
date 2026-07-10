import type { AssetRef, EvidenceRef } from "@hot-explainer/domain";

export type AgentStatus = "succeeded" | "rejected" | "failed";

export interface AgentIdentity {
  id: string;
  version: string;
}

export interface AgentUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  modelCalls: number;
  toolCalls: number;
  estimatedCostUsd?: number;
}

export type AgentUsageInput = Partial<AgentUsage>;

/** Runtime results use the canonical domain contracts so assets and evidence stay portable. */
export type AgentArtifactRef = AssetRef;
export type AgentEvidenceRef = EvidenceRef;

export type AgentErrorCode =
  | "invalid_input"
  | "invalid_output"
  | "input_guardrail_rejected"
  | "output_guardrail_rejected"
  | "guardrail_failed"
  | "execution_failed"
  | "run_cancelled";

export interface AgentError {
  code: AgentErrorCode;
  message: string;
  details?: unknown;
}

export interface AgentExecution<TOutput> {
  output: TOutput;
  usage?: AgentUsageInput;
  artifacts?: readonly AgentArtifactRef[];
  evidence?: readonly AgentEvidenceRef[];
  warnings?: readonly string[];
  metadata?: Readonly<Record<string, unknown>>;
}

interface AgentResultBase {
  agent: AgentIdentity;
  status: AgentStatus;
  usage: AgentUsage;
  artifacts: readonly AgentArtifactRef[];
  evidence: readonly AgentEvidenceRef[];
  warnings: readonly string[];
  startedAt: string;
  completedAt: string;
  durationMs: number;
  metadata?: Readonly<Record<string, unknown>>;
}

export interface AgentSuccess<TOutput> extends AgentResultBase {
  status: "succeeded";
  output: TOutput;
  error?: never;
}

export interface AgentRejection extends AgentResultBase {
  status: "rejected";
  output?: never;
  error: AgentError;
}

export interface AgentFailure extends AgentResultBase {
  status: "failed";
  output?: never;
  error: AgentError;
}

export type AgentResult<TOutput> = AgentSuccess<TOutput> | AgentRejection | AgentFailure;

export function createAgentExecution<TOutput>(
  output: TOutput,
  details: Omit<AgentExecution<TOutput>, "output"> = {}
): AgentExecution<TOutput> {
  return { output, ...details };
}

export function normalizeAgentUsage(usage: AgentUsageInput = {}): AgentUsage {
  const inputTokens = finiteNonNegative(usage.inputTokens);
  const outputTokens = finiteNonNegative(usage.outputTokens);
  const totalTokens = usage.totalTokens === undefined
    ? inputTokens + outputTokens
    : finiteNonNegative(usage.totalTokens);

  return {
    inputTokens,
    outputTokens,
    totalTokens,
    modelCalls: finiteNonNegative(usage.modelCalls),
    toolCalls: finiteNonNegative(usage.toolCalls),
    ...(usage.estimatedCostUsd === undefined
      ? {}
      : { estimatedCostUsd: finiteNonNegative(usage.estimatedCostUsd) })
  };
}

function finiteNonNegative(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0;
}
