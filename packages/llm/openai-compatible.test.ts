import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { OpenAICompatibleProvider, type HttpFetch } from "./index";

describe("OpenAICompatibleProvider", () => {
  it("sends a validated OpenAI-compatible chat request through the injected transport", async () => {
    let capturedUrl = "";
    let capturedInit: RequestInit | undefined;
    const transport: HttpFetch = async (input, init) => {
      capturedUrl = String(input);
      capturedInit = init;
      return Response.json({
        model: "qwen3.7-plus",
        choices: [{ message: { content: '{"ok":true}' } }],
        usage: { prompt_tokens: 8, completion_tokens: 4 }
      });
    };
    const provider = new OpenAICompatibleProvider(
      { apiKey: "test-key", baseUrl: "https://example.test/v1/", model: "qwen3.7-plus" },
      transport
    );
    const response = await provider.generate([{ role: "user", content: "返回 JSON" }], {
      agentName: "connection-test",
      responseFormat: "json",
      temperature: 0,
      enableThinking: false
    });

    assert.equal(capturedUrl, "https://example.test/v1/chat/completions");
    assert.equal(new Headers(capturedInit?.headers).get("Authorization"), "Bearer test-key");
    const body = JSON.parse(String(capturedInit?.body)) as { model: string; enable_thinking?: boolean; response_format?: { type?: string } };
    assert.equal(body.model, "qwen3.7-plus");
    assert.equal(body.response_format?.type, "json_object");
    assert.equal(body.enable_thinking, false);
    assert.equal(response.content, '{"ok":true}');
    assert.equal(response.input_tokens, 8);
  });
});
