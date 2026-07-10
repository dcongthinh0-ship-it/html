import type { ToolRegistryContract } from "./tools";

export interface ProjectService {
  readonly projectId: string;
  get<T = unknown>(key: string): Promise<T | undefined>;
  set<T = unknown>(key: string, value: T): Promise<void>;
}

export type AgentRunEventLevel = "debug" | "info" | "warn" | "error";

export interface AgentRunEvent {
  level: AgentRunEventLevel;
  type: string;
  message?: string;
  data?: Readonly<Record<string, unknown>>;
  timestamp?: string;
}

export interface RunService {
  readonly runId: string;
  readonly signal?: AbortSignal;
  now(): Date;
  emit(event: AgentRunEvent): Promise<void> | void;
}

export interface AgentContext {
  readonly project: ProjectService;
  readonly run: RunService;
  readonly tools: ToolRegistryContract;
  readonly services?: Readonly<Record<string, unknown>>;
}
