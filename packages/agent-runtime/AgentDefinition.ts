import type { ZodType } from "zod";
import type { AgentContext } from "./context";
import type { InputGuardrail, OutputGuardrail } from "./guardrails";
import type { AgentExecution, AgentIdentity } from "./result";

export interface AgentDefinition<TInput = unknown, TOutput = unknown> extends AgentIdentity {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: ZodType<TInput>;
  readonly outputSchema: ZodType<TOutput>;
  readonly inputGuardrails?: readonly InputGuardrail<TInput>[];
  readonly outputGuardrails?: readonly OutputGuardrail<TInput, TOutput>[];
  readonly metadata?: Readonly<Record<string, unknown>>;
  execute(input: TInput, context: AgentContext): Promise<AgentExecution<TOutput>> | AgentExecution<TOutput>;
}

export function defineAgent<TInput, TOutput>(
  definition: AgentDefinition<TInput, TOutput>
): AgentDefinition<TInput, TOutput> {
  if (!definition.id.trim()) throw new Error("Agent id cannot be empty");
  if (!definition.version.trim()) throw new Error("Agent version cannot be empty");
  return definition;
}
