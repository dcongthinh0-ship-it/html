import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { z } from "zod";
import {
  ToolExecutionError,
  ToolRegistry,
  executeTool,
  type AgentContext
} from "@hot-explainer/agent-runtime";
import {
  McpNamespaceCollisionError,
  McpRemoteToolError,
  McpToolAdapter,
  type McpClient
} from "./index";

const searchDescriptor = {
  name: "search",
  description: "Search a social platform",
  version: "1.2.0",
  inputSchema: {
    type: "object",
    properties: { query: { type: "string", minLength: 2 } },
    required: ["query"],
    additionalProperties: false
  },
  outputSchema: {
    type: "object",
    properties: { ids: { type: "array", items: { type: "string" } } },
    required: ["ids"],
    additionalProperties: false
  }
} as const;

describe("McpToolAdapter", () => {
  it("maps, namespaces, caches and executes a remote MCP tool", async () => {
    let listCalls = 0;
    const client: McpClient = {
      listTools: async () => {
        listCalls += 1;
        return { tools: [searchDescriptor] };
      },
      callTool: async (name, input) => ({
        structuredContent: { ids: [`${name}:${(input as { query: string }).query}`] }
      })
    };
    const adapter = new McpToolAdapter(client, {
      namespace: "youtube",
      cacheTtlMs: 10_000
    });

    const first = await adapter.getTools();
    const second = await adapter.getTools();

    assert.equal(listCalls, 1);
    assert.equal(first, second);
    assert.equal(first[0]?.id, "mcp.youtube.search");
    assert.equal(first[0]?.version, "1.2.0");
    assert.deepEqual(
      await executeTool(first[0]!, { query: "agents" }, createContext()),
      { ids: ["search:agents"] }
    );

    const refreshed = await adapter.refresh();
    assert.equal(listCalls, 2);
    assert.notEqual(refreshed, first);
  });

  it("rejects MCP inputs and outputs using JSON-schema-lite", async (t) => {
    const adapter = new McpToolAdapter({
      listTools: async () => [searchDescriptor],
      callTool: async () => ({ output: { ids: [42] } })
    }, { namespace: "social" });
    const [tool] = await adapter.getTools();

    await t.test("input", async () => {
      await assert.rejects(
        () => executeTool(tool!, { query: "x" }, createContext()),
        (error: unknown) => error instanceof ToolExecutionError
          && error.code === "invalid_tool_input"
      );
    });

    await t.test("output", async () => {
      await assert.rejects(
        () => executeTool(tool!, { query: "agents" }, createContext()),
        (error: unknown) => error instanceof ToolExecutionError
          && error.code === "invalid_tool_output"
      );
    });
  });

  it("fails atomically when a namespace maps onto an existing tool identity", async () => {
    const client: McpClient = {
      listTools: async () => [searchDescriptor],
      callTool: async () => ({ output: { ids: [] } })
    };
    const registry = new ToolRegistry();
    await new McpToolAdapter(client, { namespace: "youtube" }).registerTools(registry);

    await assert.rejects(
      () => new McpToolAdapter(client, { namespace: "youtube" }).registerTools(registry),
      (error: unknown) => error instanceof McpNamespaceCollisionError
        && error.identities[0] === "mcp.youtube.search@1.2.0"
    );
    assert.equal(registry.list().length, 1);
  });

  it("supports non-lite remote schemas only through explicit validation overrides", async () => {
    const adapter = new McpToolAdapter({
      listTools: async () => [{
        ...searchDescriptor,
        name: "custom-search",
        inputSchema: { $ref: "transport://schemas/SearchInput" },
        outputSchema: { $ref: "transport://schemas/SearchOutput" }
      }],
      callTool: async () => ({ output: { count: 2 } })
    }, {
      namespace: "custom",
      validation: {
        "custom-search": {
          inputSchema: z.object({ query: z.string().min(1) }),
          outputSchema: z.object({ count: z.number().int().nonnegative() })
        }
      }
    });

    const [tool] = await adapter.getTools();
    assert.deepEqual(
      await executeTool(tool!, { query: "agents" }, createContext()),
      { count: 2 }
    );
  });

  it("normalizes remote failures without exposing transport-specific shapes", async () => {
    const adapter = new McpToolAdapter({
      listTools: async () => [searchDescriptor],
      callTool: async () => {
        throw { code: -32_001, message: "Provider quota exceeded", retryable: true };
      }
    }, { namespace: "youtube" });
    const [tool] = await adapter.getTools();

    await assert.rejects(
      () => executeTool(tool!, { query: "agents" }, createContext()),
      (error: unknown) => error instanceof McpRemoteToolError
        && error.code === "mcp_remote_error"
        && error.remoteCode === -32_001
        && error.retryable
        && error.namespace === "youtube"
        && error.toolName === "search"
    );
  });
});

function createContext(): AgentContext {
  return {
    project: {
      projectId: "project-1",
      get: async () => undefined,
      set: async () => undefined
    },
    run: {
      runId: "run-1",
      now: () => new Date("2026-07-10T08:00:00Z"),
      emit: () => undefined
    },
    tools: new ToolRegistry()
  };
}
