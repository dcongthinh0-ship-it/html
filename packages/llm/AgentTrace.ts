import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";

export interface ToolCallTrace {
  toolId: string;
  durationMs: number;
  success: boolean;
  errorCode?: string;
}

export interface AgentCallTrace {
  projectId: string;
  nodeId: string;
  agentId: string;
  agentVersion: string;
  skillId: string;
  skillVersion: string;
  promptVersion: string;
  provider: string;
  model: string;
  startedAt: string;
  durationMs: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  success: boolean;
  toolCalls: readonly ToolCallTrace[];
  errorCode?: string;
}

export interface AgentTraceSink {
  write(trace: AgentCallTrace): Promise<void>;
}

export class JsonlAgentTraceSink implements AgentTraceSink {
  constructor(private readonly filePath: string) {}

  async write(trace: AgentCallTrace) {
    await mkdir(path.dirname(this.filePath), { recursive: true });
    await appendFile(this.filePath, `${JSON.stringify(trace)}\n`, "utf8");
  }
}

export class AgentTraceRecorder {
  constructor(private readonly sink: AgentTraceSink) {}

  record(trace: AgentCallTrace) {
    if (trace.durationMs < 0 || trace.inputTokens < 0 || trace.outputTokens < 0 || trace.costUsd < 0) {
      throw new RangeError("Trace metrics cannot be negative");
    }
    return this.sink.write({ ...trace, toolCalls: [...trace.toolCalls] });
  }
}
