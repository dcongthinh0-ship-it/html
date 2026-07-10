import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { evidenceRefSchema } from "@hot-explainer/domain";
import {
  AgentRegistry,
  LegacyAgentAdapter,
  allow,
  createAgentExecution,
  createFunctionTool,
  defineAgent,
  defineTool,
  executeAgent,
  executeTool,
  reject,
  type AgentContext,
  ToolExecutionError,
  ToolRegistry,
  type ToolDefinition,
  type ToolRegistryContract
} from "./index";

const inputSchema = z.object({ topic: z.string().min(1) });
const outputSchema = z.object({ title: z.string().min(1) });

function agent(version: string) {
  return defineAgent({
    id: "script-writer",
    version,
    name: "Script writer",
    description: "Produces a title",
    inputSchema,
    outputSchema,
    execute: ({ topic }) => createAgentExecution({ title: topic })
  });
}

test("registry protects duplicate versions and resolves the latest semantic version", () => {
  const registry = new AgentRegistry();
  registry.register(agent("1.9.0"));
  registry.register(agent("1.10.0-beta.1"));
  registry.register(agent("1.10.0"));

  assert.equal(registry.resolve("script-writer")?.version, "1.10.0");
  assert.equal(registry.resolve("script-writer", "1.9.0")?.version, "1.9.0");
  assert.throws(() => registry.register(agent("1.10.0")), /already registered/);
});

test("executor rejects input that does not satisfy the input schema", async () => {
  let called = false;
  const definition = {
    ...agent("2.0.0"),
    execute: () => {
      called = true;
      return createAgentExecution({ title: "should not run" });
    }
  };

  const result = await executeAgent(definition, { topic: "" }, createContext());

  assert.equal(result.status, "rejected");
  assert.equal(result.error?.code, "invalid_input");
  assert.equal(called, false);
});

test("input and output guardrails can reject otherwise valid data", async (t) => {
  await t.test("input guardrail", async () => {
    const definition = defineAgent({
      ...agent("2.1.0"),
      inputGuardrails: [
        {
          id: "blocked-topic",
          evaluate: ({ topic }) => topic === "blocked" ? reject("Topic is blocked") : allow()
        }
      ]
    });

    const result = await executeAgent(definition, { topic: "blocked" }, createContext());
    assert.equal(result.status, "rejected");
    assert.equal(result.error?.code, "input_guardrail_rejected");
  });

  await t.test("output guardrail", async () => {
    const definition = defineAgent({
      ...agent("2.2.0"),
      outputGuardrails: [
        {
          id: "title-length",
          evaluate: ({ title }) => title.length < 5 ? reject("Title is too short") : allow()
        }
      ]
    });

    const result = await executeAgent(definition, { topic: "tiny" }, createContext());
    assert.equal(result.status, "rejected");
    assert.equal(result.error?.code, "output_guardrail_rejected");
  });
});

test("legacy adapter validates and executes an existing async function", async () => {
  const evidence = evidenceRefSchema.parse({
    evidenceId: "evidence-1",
    projectId: "project-1",
    sourceAssetId: "asset-source-1",
    locator: { type: "url", url: "https://example.com/source" },
    createdAt: "2026-07-10T08:00:00Z",
    claim: "The source supports the generated title."
  });
  const definition = LegacyAgentAdapter.wrap(
    {
      id: "legacy-script",
      version: "1.0.0",
      name: "Legacy script",
      description: "Wraps the original function",
      inputSchema,
      outputSchema,
      decorateResult: () => ({
        usage: { modelCalls: 1, inputTokens: 4, outputTokens: 2 },
        evidence: [evidence]
      })
    },
    async ({ topic }) => ({ title: `About ${topic}` })
  );

  const result = await executeAgent(definition, { topic: "agents" }, createContext());

  assert.equal(result.status, "succeeded");
  if (result.status !== "succeeded") return;
  assert.deepEqual(result.output, { title: "About agents" });
  assert.equal(result.usage.totalTokens, 6);
  assert.equal(result.usage.modelCalls, 1);
  assert.equal(result.evidence[0]?.evidenceId, "evidence-1");
});

test("tool registry resolves versions and executes a validated local function tool", async () => {
  const registry = new ToolRegistry();
  const makeTool = (version: string) => createFunctionTool(
    {
      id: "text.uppercase",
      version,
      name: "Uppercase text",
      description: "Converts text to uppercase",
      inputSchema: z.object({ text: z.string().min(1) }),
      outputSchema: z.object({ text: z.string().min(1) })
    },
    ({ text }) => ({ text: text.toUpperCase() })
  );

  registry.register(makeTool("1.9.0"));
  registry.register(makeTool("1.10.0"));

  assert.equal(registry.resolve("text.uppercase")?.version, "1.10.0");
  assert.throws(() => registry.register(makeTool("1.10.0")), /already registered/);
  assert.deepEqual(
    await executeTool(registry.require("text.uppercase"), { text: "agents" }, createContext()),
    { text: "AGENTS" }
  );
});

test("tool execution rejects bad input and bad output", async (t) => {
  let called = false;
  const badOutputTool = defineTool({
    id: "text.length",
    version: "1.0.0",
    name: "Text length",
    description: "Returns text length",
    inputSchema: z.object({ text: z.string().min(1) }),
    outputSchema: z.object({ length: z.number().int().nonnegative() }),
    execute: () => {
      called = true;
      return { length: -1 };
    }
  });

  await t.test("invalid input never reaches the handler", async () => {
    await assert.rejects(
      () => executeTool(badOutputTool, { text: "" }, createContext()),
      (error: unknown) => error instanceof ToolExecutionError
        && error.code === "invalid_tool_input"
    );
    assert.equal(called, false);
  });

  await t.test("invalid output is rejected after the handler", async () => {
    await assert.rejects(
      () => executeTool(badOutputTool, { text: "agents" }, createContext()),
      (error: unknown) => error instanceof ToolExecutionError
        && error.code === "invalid_tool_output"
    );
    assert.equal(called, true);
  });
});

function createContext(): AgentContext {
  let tick = 0;
  const tools: ToolRegistryContract = {
    register: () => undefined,
    resolve: () => undefined,
    require: () => {
      throw new Error("Tool not found");
    },
    has: () => false,
    list: () => [] as ToolDefinition[]
  };

  return {
    project: {
      projectId: "project-1",
      get: async () => undefined,
      set: async () => undefined
    },
    run: {
      runId: "run-1",
      now: () => new Date(1_000 + tick++ * 5),
      emit: () => undefined
    },
    tools
  };
}
