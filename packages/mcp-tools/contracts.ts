export interface McpRequestOptions {
  readonly signal?: AbortSignal;
}

/**
 * The transport owns protocol framing and authentication. The adapter only
 * needs catalogue discovery and a value-returning tool call.
 */
export interface McpClient {
  listTools(options?: McpRequestOptions): Promise<unknown>;
  callTool(name: string, input: unknown, options?: McpRequestOptions): Promise<unknown>;
}

export interface McpCallToolResult<TOutput = unknown> {
  readonly output?: TOutput;
  readonly structuredContent?: TOutput;
  readonly content?: unknown;
  readonly isError?: boolean;
  readonly error?: unknown;
}
