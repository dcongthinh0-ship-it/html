import { BaseLLMProvider, type LLMCallOptions, type LLMMessage, type LLMResponse } from "./BaseLLMProvider";
import { createProxyAwareFetch, type HttpFetch } from "./ProxyAwareFetch";

export interface OpenAICompatibleConfig {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  timeoutMs?: number;
}

export class OpenAICompatibleProvider extends BaseLLMProvider {
  readonly name: string = "openai-compatible";
  readonly model: string;

  constructor(
    private config: OpenAICompatibleConfig,
    private readonly httpFetch: HttpFetch = createProxyAwareFetch()
  ) {
    super();
    this.model = config.model || "gpt-compatible";
  }

  async generate(messages: LLMMessage[], options: LLMCallOptions): Promise<LLMResponse> {
    if (!this.config.apiKey || !this.config.baseUrl) {
      return {
        model: this.model,
        content: JSON.stringify({
          offline: true,
          agent_name: options.agentName,
          summary: "No provider credentials found. Generated deterministic local placeholder.",
          prompt_preview: messages.map((message) => message.content).join("\n").slice(0, 500)
        })
      };
    }

    const response = await this.httpFetch(`${this.config.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.config.apiKey}`
      },
      signal: AbortSignal.timeout(options.timeoutMs ?? this.config.timeoutMs ?? 120_000),
      body: JSON.stringify({
        model: this.model,
        messages,
        temperature: options.temperature ?? 0.4,
        ...(options.enableThinking === undefined ? {} : { enable_thinking: options.enableThinking }),
        response_format: options.responseFormat === "json" ? { type: "json_object" } : undefined
      })
    });

    if (!response.ok) {
      throw new Error(`LLM request failed: ${response.status} ${await response.text()}`);
    }

    const data = await response.json();
    return {
      content: data.choices?.[0]?.message?.content ?? "",
      model: data.model ?? this.model,
      input_tokens: data.usage?.prompt_tokens,
      output_tokens: data.usage?.completion_tokens
    };
  }
}
