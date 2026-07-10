import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";

export interface LLMCallLog {
  agent_name: string;
  model: string;
  prompt: string;
  response: string;
  started_at: string;
  finished_at: string;
  duration_ms: number;
  success: boolean;
  error?: string;
  input_tokens?: number;
  output_tokens?: number;
  project_id?: string;
  node_id?: string;
  prompt_version?: string;
  tool_calls?: Array<{ tool_id: string; duration_ms: number; success: boolean }>;
  cost_usd?: number;
}

export class LLMCallLogger {
  constructor(private logFile: string) {}

  async write(entry: LLMCallLog) {
    await mkdir(path.dirname(this.logFile), { recursive: true });
    await appendFile(this.logFile, `${JSON.stringify(entry)}\n`, "utf8");
  }
}
