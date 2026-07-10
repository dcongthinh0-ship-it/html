import type { AgentContext } from "./context";
import type { AgentIdentity } from "./result";

export type GuardrailStage = "input" | "output";

export type GuardrailResult =
  | { allowed: true }
  | {
      allowed: false;
      message: string;
      code?: string;
      details?: unknown;
    };

export interface GuardrailContext<TInput = unknown> {
  readonly agent: AgentIdentity;
  readonly stage: GuardrailStage;
  readonly input: TInput;
  readonly runtime: AgentContext;
}

export interface Guardrail<TValue, TInput = unknown> {
  readonly id: string;
  readonly description?: string;
  evaluate(
    value: TValue,
    context: GuardrailContext<TInput>
  ): Promise<GuardrailResult> | GuardrailResult;
}

export type InputGuardrail<TInput> = Guardrail<TInput, TInput>;
export type OutputGuardrail<TInput, TOutput> = Guardrail<TOutput, TInput>;

export function allow(): GuardrailResult {
  return { allowed: true };
}

export function reject(message: string, details?: unknown, code?: string): GuardrailResult {
  return {
    allowed: false,
    message,
    ...(code ? { code } : {}),
    ...(details === undefined ? {} : { details })
  };
}
