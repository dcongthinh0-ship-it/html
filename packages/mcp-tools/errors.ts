export type McpAdapterErrorCode =
  | "mcp_invalid_catalogue"
  | "mcp_namespace_collision"
  | "mcp_remote_error";

export class McpAdapterError extends Error {
  readonly name: string = "McpAdapterError";

  constructor(
    readonly code: McpAdapterErrorCode,
    message: string,
    readonly details?: unknown,
    options?: ErrorOptions
  ) {
    super(message, options);
  }
}

export class McpNamespaceCollisionError extends McpAdapterError {
  readonly name: string = "McpNamespaceCollisionError";

  constructor(readonly identities: readonly string[]) {
    super(
      "mcp_namespace_collision",
      `MCP tool identity collision: ${identities.join(", ")}`,
      { identities }
    );
  }
}

export class McpRemoteToolError extends McpAdapterError {
  readonly name: string = "McpRemoteToolError";
  readonly code = "mcp_remote_error" as const;

  constructor(
    message: string,
    readonly namespace: string,
    readonly toolName: string,
    readonly remoteCode?: string | number,
    readonly retryable = false,
    details?: unknown,
    options?: ErrorOptions
  ) {
    super("mcp_remote_error", message, details, options);
  }
}

export function normalizeMcpRemoteError(
  error: unknown,
  namespace: string,
  toolName: string
): McpRemoteToolError {
  if (error instanceof McpRemoteToolError) return error;
  const payload = errorPayload(error);
  return new McpRemoteToolError(
    payload.message ?? `Remote MCP tool failed: ${namespace}/${toolName}`,
    namespace,
    toolName,
    payload.code,
    payload.retryable ?? false,
    payload.details,
    { cause: error }
  );
}

function errorPayload(error: unknown): {
  message?: string;
  code?: string | number;
  retryable?: boolean;
  details?: unknown;
} {
  if (error instanceof Error) {
    const record = error as Error & {
      code?: string | number;
      retryable?: boolean;
      details?: unknown;
    };
    return {
      message: error.message,
      code: record.code,
      retryable: record.retryable,
      details: record.details
    };
  }
  if (isRecord(error)) {
    const nested = isRecord(error.error) ? error.error : error;
    return {
      message: typeof nested.message === "string" ? nested.message : undefined,
      code: typeof nested.code === "string" || typeof nested.code === "number"
        ? nested.code
        : undefined,
      retryable: typeof nested.retryable === "boolean" ? nested.retryable : undefined,
      details: nested.data ?? nested.details
    };
  }
  return { details: error };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
