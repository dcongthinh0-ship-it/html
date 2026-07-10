import type { ZodType } from "zod";
import type { AgentContext } from "./context";
import { assertValidVersion, compareVersions } from "./version";

export interface ToolIdentity {
  id: string;
  version: string;
}

export interface ToolDefinition<TInput = unknown, TOutput = unknown> extends ToolIdentity {
  name: string;
  description: string;
  inputSchema: ZodType<TInput>;
  outputSchema: ZodType<TOutput>;
  metadata?: Readonly<Record<string, unknown>>;
  execute(input: TInput, context: AgentContext): Promise<TOutput> | TOutput;
}

/**
 * Runtime-facing contract. Implementations may be in-memory, persisted, or
 * backed by a remote tool catalogue without changing an agent definition.
 */
export interface ToolRegistryContract {
  register<TInput, TOutput>(definition: ToolDefinition<TInput, TOutput>): void;
  resolve(id: string, version?: string): ToolDefinition | undefined;
  require(id: string, version?: string): ToolDefinition;
  has(id: string, version?: string): boolean;
  list(id?: string): readonly ToolDefinition[];
}

export type ToolExecutionErrorCode =
  | "invalid_tool_input"
  | "invalid_tool_output"
  | "tool_run_cancelled";

export class ToolExecutionError extends Error {
  readonly name = "ToolExecutionError";

  constructor(
    readonly code: ToolExecutionErrorCode,
    message: string,
    readonly tool: ToolIdentity,
    readonly details?: unknown
  ) {
    super(message);
  }
}

/** Define an in-process function tool without coupling it to a registry. */
export function defineTool<TInput, TOutput>(
  definition: ToolDefinition<TInput, TOutput>
): ToolDefinition<TInput, TOutput> {
  if (!definition.id.trim()) throw new Error("Tool id cannot be empty");
  if (!definition.name.trim()) throw new Error("Tool name cannot be empty");
  assertValidVersion(definition.version);
  return definition;
}

/** Adapter for an existing local function that should be exposed as a tool. */
export function createFunctionTool<TInput, TOutput>(
  definition: Omit<ToolDefinition<TInput, TOutput>, "execute">,
  execute: ToolDefinition<TInput, TOutput>["execute"]
): ToolDefinition<TInput, TOutput> {
  return defineTool({ ...definition, execute });
}

/**
 * In-memory, version-aware implementation used by agents and workflow nodes.
 * Definitions are immutable by identity: replacing a registered version is an
 * explicit error so a running workflow cannot silently change behavior.
 */
export class ToolRegistry implements ToolRegistryContract {
  private readonly definitions = new Map<string, Map<string, ToolDefinition>>();

  register<TInput, TOutput>(definition: ToolDefinition<TInput, TOutput>): void {
    defineTool(definition);
    const id = definition.id.trim();
    const versions = this.definitions.get(id) ?? new Map<string, ToolDefinition>();
    if (versions.has(definition.version)) {
      throw new Error(`Tool already registered: ${id}@${definition.version}`);
    }
    versions.set(definition.version, definition as ToolDefinition);
    this.definitions.set(id, versions);
  }

  resolve<TInput = unknown, TOutput = unknown>(
    id: string,
    version?: string
  ): ToolDefinition<TInput, TOutput> | undefined {
    const versions = this.definitions.get(id);
    if (!versions) return undefined;
    if (version) {
      return versions.get(version) as ToolDefinition<TInput, TOutput> | undefined;
    }

    const latestVersion = [...versions.keys()].sort(compareVersions).at(-1);
    return latestVersion
      ? versions.get(latestVersion) as ToolDefinition<TInput, TOutput>
      : undefined;
  }

  require<TInput = unknown, TOutput = unknown>(
    id: string,
    version?: string
  ): ToolDefinition<TInput, TOutput> {
    const definition = this.resolve<TInput, TOutput>(id, version);
    if (!definition) {
      throw new Error(`Tool not registered: ${id}${version ? `@${version}` : ""}`);
    }
    return definition;
  }

  has(id: string, version?: string): boolean {
    return this.resolve(id, version) !== undefined;
  }

  list(id?: string): readonly ToolDefinition[] {
    const definitions = id
      ? [...(this.definitions.get(id)?.values() ?? [])]
      : [...this.definitions.values()].flatMap((versions) => [...versions.values()]);
    return definitions.sort((left, right) => {
      const idOrder = left.id.localeCompare(right.id);
      return idOrder || compareVersions(left.version, right.version);
    });
  }
}

/** Validate both sides of a tool call while preserving the tool's own errors. */
export async function executeTool<TInput, TOutput>(
  definition: ToolDefinition<TInput, TOutput>,
  rawInput: unknown,
  context: AgentContext
): Promise<TOutput> {
  const identity: ToolIdentity = { id: definition.id, version: definition.version };
  if (context.run.signal?.aborted) {
    throw new ToolExecutionError(
      "tool_run_cancelled",
      `Tool run was cancelled before execution: ${definition.id}`,
      identity
    );
  }

  const inputResult = await definition.inputSchema.safeParseAsync(rawInput);
  if (!inputResult.success) {
    throw new ToolExecutionError(
      "invalid_tool_input",
      `Tool input did not match its schema: ${definition.id}`,
      identity,
      formatSchemaIssues(inputResult.error.issues)
    );
  }

  const output = await definition.execute(inputResult.data, context);
  const outputResult = await definition.outputSchema.safeParseAsync(output);
  if (!outputResult.success) {
    throw new ToolExecutionError(
      "invalid_tool_output",
      `Tool output did not match its schema: ${definition.id}`,
      identity,
      formatSchemaIssues(outputResult.error.issues)
    );
  }
  return outputResult.data;
}

function formatSchemaIssues(
  issues: readonly { code: string; path: (string | number)[]; message: string }[]
) {
  return issues.map((issue) => ({
    code: issue.code,
    path: issue.path,
    message: issue.message
  }));
}
