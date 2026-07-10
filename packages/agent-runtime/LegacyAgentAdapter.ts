import type { ZodType } from "zod";
import { defineAgent, type AgentDefinition } from "./AgentDefinition";
import type { AgentContext } from "./context";
import type { InputGuardrail, OutputGuardrail } from "./guardrails";
import { createAgentExecution, type AgentExecution } from "./result";

export type LegacyAgentFunction<TInput, TOutput> = (
  input: TInput,
  context: AgentContext
) => Promise<TOutput> | TOutput;

export interface LegacyAgentAdapterOptions<TInput, TOutput> {
  id: string;
  version: string;
  name: string;
  description: string;
  inputSchema: ZodType<TInput>;
  outputSchema: ZodType<TOutput>;
  inputGuardrails?: readonly InputGuardrail<TInput>[];
  outputGuardrails?: readonly OutputGuardrail<TInput, TOutput>[];
  metadata?: Readonly<Record<string, unknown>>;
  decorateResult?: (
    output: TOutput,
    input: TInput,
    context: AgentContext
  ) => Omit<AgentExecution<TOutput>, "output">;
}

export class LegacyAgentAdapter {
  static wrap<TInput, TOutput>(
    options: LegacyAgentAdapterOptions<TInput, TOutput>,
    legacyAgent: LegacyAgentFunction<TInput, TOutput>
  ): AgentDefinition<TInput, TOutput> {
    return defineAgent({
      ...options,
      async execute(input, context) {
        const output = await legacyAgent(input, context);
        const details = options.decorateResult?.(output, input, context) ?? {};
        return createAgentExecution(output, details);
      }
    });
  }
}

export function adaptLegacyAgent<TInput, TOutput>(
  options: LegacyAgentAdapterOptions<TInput, TOutput>,
  legacyAgent: LegacyAgentFunction<TInput, TOutput>
): AgentDefinition<TInput, TOutput> {
  return LegacyAgentAdapter.wrap(options, legacyAgent);
}
