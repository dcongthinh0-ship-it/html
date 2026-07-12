export interface LLMMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LLMCallOptions {
  agentName: string;
  temperature?: number;
  responseFormat?: "text" | "json";
  /** Long-form structured writers may need more time than a short chat response. */
  timeoutMs?: number;
  /** Qwen hybrid models can skip hidden reasoning for latency-sensitive creative drafting. */
  enableThinking?: boolean;
}

export interface LLMResponse {
  content: string;
  model: string;
  input_tokens?: number;
  output_tokens?: number;
}

export abstract class BaseLLMProvider {
  abstract readonly name: string;
  abstract readonly model: string;
  abstract generate(messages: LLMMessage[], options: LLMCallOptions): Promise<LLMResponse>;
}
