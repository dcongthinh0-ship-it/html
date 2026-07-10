import {
  defineTool,
  type ToolDefinition,
  type ToolRegistryContract
} from "@hot-explainer/agent-runtime";
import { z, type ZodType } from "zod";
import type { McpClient } from "./contracts";
import {
  McpAdapterError,
  McpNamespaceCollisionError,
  normalizeMcpRemoteError
} from "./errors";
import {
  parseJsonSchemaLite,
  parseMcpToolList,
  type McpToolDescriptor
} from "./schemas";
import { jsonSchemaLiteToZod } from "./validation";

export interface McpToolValidationOverride {
  readonly inputSchema?: ZodType<unknown>;
  readonly outputSchema?: ZodType<unknown>;
  readonly unwrapResult?: (result: unknown) => unknown;
}

export interface McpToolAdapterOptions {
  readonly namespace: string;
  readonly defaultVersion?: string;
  readonly cacheTtlMs?: number;
  readonly validation?: Readonly<Record<string, McpToolValidationOverride>>;
  readonly now?: () => number;
}

export interface McpToolQueryOptions {
  readonly forceRefresh?: boolean;
  readonly signal?: AbortSignal;
}

interface CachedTools {
  readonly expiresAt: number;
  readonly tools: readonly ToolDefinition[];
}

/** Maps a remote MCP catalogue into normal, validated Agent Runtime tools. */
export class McpToolAdapter {
  readonly namespace: string;
  private readonly defaultVersion: string;
  private readonly cacheTtlMs: number;
  private readonly validation: Readonly<Record<string, McpToolValidationOverride>>;
  private readonly now: () => number;
  private cache?: CachedTools;

  constructor(
    private readonly client: McpClient,
    options: McpToolAdapterOptions
  ) {
    this.namespace = normalizeNamespace(options.namespace);
    this.defaultVersion = options.defaultVersion ?? "1.0.0";
    this.cacheTtlMs = Math.max(0, options.cacheTtlMs ?? 60_000);
    this.validation = options.validation ?? {};
    this.now = options.now ?? Date.now;
  }

  async getTools(options: McpToolQueryOptions = {}): Promise<readonly ToolDefinition[]> {
    if (!options.forceRefresh && this.cache && this.cache.expiresAt > this.now()) {
      return this.cache.tools;
    }
    return this.loadTools(options.signal);
  }

  async refresh(signal?: AbortSignal): Promise<readonly ToolDefinition[]> {
    return this.loadTools(signal);
  }

  clearCache(): void {
    this.cache = undefined;
  }

  async registerTools(
    registry: ToolRegistryContract,
    options: McpToolQueryOptions = {}
  ): Promise<readonly ToolDefinition[]> {
    const tools = await this.getTools(options);
    const collisions = tools
      .filter((tool) => registry.has(tool.id, tool.version))
      .map((tool) => `${tool.id}@${tool.version}`);
    if (collisions.length > 0) throw new McpNamespaceCollisionError(collisions);

    for (const tool of tools) registry.register(tool);
    return tools;
  }

  private async loadTools(signal?: AbortSignal): Promise<readonly ToolDefinition[]> {
    let descriptors: readonly McpToolDescriptor[];
    try {
      descriptors = parseMcpToolList(await this.client.listTools({ signal }));
    } catch (error) {
      if (error instanceof McpAdapterError) throw error;
      throw new McpAdapterError(
        "mcp_invalid_catalogue",
        `Invalid MCP tool catalogue for namespace ${this.namespace}`,
        error instanceof Error ? { name: error.name, message: error.message } : { value: error },
        { cause: error }
      );
    }

    let tools: readonly ToolDefinition[];
    try {
      tools = Object.freeze(descriptors.map((descriptor) => this.mapTool(descriptor)));
    } catch (error) {
      if (error instanceof McpAdapterError) throw error;
      throw new McpAdapterError(
        "mcp_invalid_catalogue",
        `MCP tool schemas are not supported for namespace ${this.namespace}`,
        error instanceof Error ? { name: error.name, message: error.message } : { value: error },
        { cause: error }
      );
    }
    const identities = tools.map((tool) => `${tool.id}@${tool.version}`);
    const duplicates = identities.filter((identity, index) => identities.indexOf(identity) !== index);
    if (duplicates.length > 0) {
      throw new McpNamespaceCollisionError([...new Set(duplicates)]);
    }

    this.cache = Object.freeze({
      tools,
      expiresAt: this.now() + this.cacheTtlMs
    });
    return tools;
  }

  private mapTool(descriptor: McpToolDescriptor): ToolDefinition {
    const override = this.validation[descriptor.name];
    const inputSchema = override?.inputSchema
      ?? jsonSchemaLiteToZod(
        parseJsonSchemaLite(descriptor.inputSchema),
        `${descriptor.name} input`
      );
    const outputSchema = override?.outputSchema
      ?? (descriptor.outputSchema
        ? jsonSchemaLiteToZod(
          parseJsonSchemaLite(descriptor.outputSchema),
          `${descriptor.name} output`
        )
        : z.unknown());
    const id = namespacedToolId(this.namespace, descriptor.name);

    return defineTool({
      id,
      version: descriptor.version ?? this.defaultVersion,
      name: descriptor.name,
      description: descriptor.description ?? `MCP tool ${descriptor.name} from ${this.namespace}`,
      inputSchema,
      outputSchema,
      metadata: Object.freeze({
        source: "mcp",
        namespace: this.namespace,
        remoteToolName: descriptor.name,
        ...(descriptor.annotations ? { annotations: descriptor.annotations } : {})
      }),
      execute: async (input, context) => {
        let result: unknown;
        try {
          result = await this.client.callTool(descriptor.name, input, {
            signal: context.run.signal
          });
          if (isRecord(result) && result.isError === true) {
            throw normalizeMcpRemoteError(
              result.error ?? resultToErrorPayload(result),
              this.namespace,
              descriptor.name
            );
          }
        } catch (error) {
          throw normalizeMcpRemoteError(error, this.namespace, descriptor.name);
        }
        return override?.unwrapResult
          ? override.unwrapResult(result)
          : unwrapMcpResult(result);
      }
    });
  }
}

export function namespacedToolId(namespace: string, remoteToolName: string): string {
  return `mcp.${normalizeNamespace(namespace)}.${remoteToolName}`;
}

function normalizeNamespace(namespace: string): string {
  const normalized = namespace.trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/u.test(normalized)) {
    throw new Error(`Invalid MCP namespace: ${namespace}`);
  }
  return normalized;
}

function unwrapMcpResult(result: unknown): unknown {
  if (!isRecord(result)) return result;
  if (Object.prototype.hasOwnProperty.call(result, "output")) return result.output;
  if (Object.prototype.hasOwnProperty.call(result, "structuredContent")) {
    return result.structuredContent;
  }
  if (Object.prototype.hasOwnProperty.call(result, "content")) return result.content;
  return result;
}

function resultToErrorPayload(result: Record<string, unknown>): unknown {
  const content = result.content;
  if (Array.isArray(content)) {
    const message = content
      .filter(isRecord)
      .map((item) => typeof item.text === "string" ? item.text : "")
      .filter(Boolean)
      .join("\n");
    if (message) return { message };
  }
  return result;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
