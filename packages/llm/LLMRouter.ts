import { BaseLLMProvider, type LLMCallOptions, type LLMMessage, type LLMResponse } from "./BaseLLMProvider";
import { BailianProvider } from "./BailianProvider";
import { LLMCallLogger } from "./LLMCallLogger";

export class LLMRouter {
  constructor(private provider: BaseLLMProvider = new BailianProvider()) {}

  async generate(messages: LLMMessage[], options: LLMCallOptions, logger?: LLMCallLogger): Promise<LLMResponse> {
    const started = Date.now();
    const startedAt = new Date(started).toISOString();
    const prompt = messages.map((message) => `${message.role}: ${message.content}`).join("\n\n");
    try {
      const response = await this.provider.generate(messages, options);
      await logger?.write({
        agent_name: options.agentName,
        model: response.model,
        prompt,
        response: response.content,
        started_at: startedAt,
        finished_at: new Date().toISOString(),
        duration_ms: Date.now() - started,
        success: true,
        input_tokens: response.input_tokens,
        output_tokens: response.output_tokens
      });
      return response;
    } catch (error) {
      await logger?.write({
        agent_name: options.agentName,
        model: this.provider.model,
        prompt,
        response: "",
        started_at: startedAt,
        finished_at: new Date().toISOString(),
        duration_ms: Date.now() - started,
        success: false,
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }
}
