import type { AgentDefinition } from "./AgentDefinition";
import type { AgentContext } from "./context";
import type { Guardrail, GuardrailResult, GuardrailStage } from "./guardrails";
import {
  normalizeAgentUsage,
  type AgentError,
  type AgentExecution,
  type AgentFailure,
  type AgentIdentity,
  type AgentRejection,
  type AgentResult
} from "./result";

export async function executeAgent<TInput, TOutput>(
  definition: AgentDefinition<TInput, TOutput>,
  rawInput: unknown,
  context: AgentContext
): Promise<AgentResult<TOutput>> {
  const started = context.run.now();
  const identity: AgentIdentity = { id: definition.id, version: definition.version };

  if (context.run.signal?.aborted) {
    return unsuccessful("failed", identity, started, context, {
      code: "run_cancelled",
      message: "Agent run was cancelled before execution"
    });
  }

  const inputResult = await definition.inputSchema.safeParseAsync(rawInput);
  if (!inputResult.success) {
    return unsuccessful("rejected", identity, started, context, {
      code: "invalid_input",
      message: "Agent input did not match its schema",
      details: formatSchemaIssues(inputResult.error.issues)
    });
  }
  const input = inputResult.data;

  const inputGuardrail = await evaluateGuardrails(
    definition.inputGuardrails ?? [],
    input,
    input,
    "input",
    identity,
    context
  );
  if (inputGuardrail.kind === "error") {
    return unsuccessful("failed", identity, started, context, inputGuardrail.error);
  }
  if (inputGuardrail.kind === "rejected") {
    return unsuccessful("rejected", identity, started, context, {
      code: "input_guardrail_rejected",
      message: inputGuardrail.result.message,
      details: guardrailDetails(inputGuardrail.guardrailId, inputGuardrail.result)
    });
  }

  let execution: AgentExecution<TOutput>;
  try {
    execution = await definition.execute(input, context);
  } catch (error) {
    return unsuccessful("failed", identity, started, context, {
      code: "execution_failed",
      message: errorMessage(error),
      details: errorDetails(error)
    });
  }

  const outputResult = await definition.outputSchema.safeParseAsync(execution.output);
  if (!outputResult.success) {
    return unsuccessful(
      "failed",
      identity,
      started,
      context,
      {
        code: "invalid_output",
        message: "Agent output did not match its schema",
        details: formatSchemaIssues(outputResult.error.issues)
      },
      execution
    );
  }

  const outputGuardrail = await evaluateGuardrails(
    definition.outputGuardrails ?? [],
    outputResult.data,
    input,
    "output",
    identity,
    context
  );
  if (outputGuardrail.kind === "error") {
    return unsuccessful("failed", identity, started, context, outputGuardrail.error, execution);
  }
  if (outputGuardrail.kind === "rejected") {
    return unsuccessful(
      "rejected",
      identity,
      started,
      context,
      {
        code: "output_guardrail_rejected",
        message: outputGuardrail.result.message,
        details: guardrailDetails(outputGuardrail.guardrailId, outputGuardrail.result)
      },
      execution
    );
  }

  const completed = context.run.now();
  return {
    agent: identity,
    status: "succeeded",
    output: outputResult.data,
    usage: normalizeAgentUsage(execution.usage),
    artifacts: execution.artifacts ?? [],
    evidence: execution.evidence ?? [],
    warnings: execution.warnings ?? [],
    startedAt: started.toISOString(),
    completedAt: completed.toISOString(),
    durationMs: Math.max(0, completed.getTime() - started.getTime()),
    ...(execution.metadata ? { metadata: execution.metadata } : {})
  } satisfies AgentResult<TOutput>;
}

type GuardrailEvaluation =
  | { kind: "allowed" }
  | { kind: "rejected"; guardrailId: string; result: Extract<GuardrailResult, { allowed: false }> }
  | { kind: "error"; error: AgentError };

async function evaluateGuardrails<TValue, TInput>(
  guardrails: readonly Guardrail<TValue, TInput>[],
  value: TValue,
  input: TInput,
  stage: GuardrailStage,
  agent: AgentIdentity,
  runtime: AgentContext
): Promise<GuardrailEvaluation> {
  for (const guardrail of guardrails) {
    try {
      const result = await guardrail.evaluate(value, { agent, stage, input, runtime });
      if (!result.allowed) return { kind: "rejected", guardrailId: guardrail.id, result };
    } catch (error) {
      return {
        kind: "error",
        error: {
          code: "guardrail_failed",
          message: `Guardrail ${guardrail.id} failed: ${errorMessage(error)}`,
          details: errorDetails(error)
        }
      };
    }
  }
  return { kind: "allowed" };
}

function unsuccessful(
  status: "rejected" | "failed",
  agent: AgentIdentity,
  started: Date,
  context: AgentContext,
  error: AgentError,
  execution?: AgentExecution<unknown>
): AgentRejection | AgentFailure {
  const completed = context.run.now();
  const base = {
    agent,
    status,
    error,
    usage: normalizeAgentUsage(execution?.usage),
    artifacts: execution?.artifacts ?? [],
    evidence: execution?.evidence ?? [],
    warnings: execution?.warnings ?? [],
    startedAt: started.toISOString(),
    completedAt: completed.toISOString(),
    durationMs: Math.max(0, completed.getTime() - started.getTime()),
    ...(execution?.metadata ? { metadata: execution.metadata } : {})
  };
  return status === "rejected"
    ? { ...base, status: "rejected" }
    : { ...base, status: "failed" };
}

function formatSchemaIssues(issues: readonly { code: string; path: (string | number)[]; message: string }[]) {
  return issues.map((issue) => ({ code: issue.code, path: issue.path, message: issue.message }));
}

function guardrailDetails(
  guardrailId: string,
  result: Extract<GuardrailResult, { allowed: false }>
) {
  return {
    guardrailId,
    ...(result.code ? { guardrailCode: result.code } : {}),
    ...(result.details === undefined ? {} : { cause: result.details })
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown agent runtime error";
}

function errorDetails(error: unknown): unknown {
  return error instanceof Error
    ? { name: error.name, message: error.message }
    : { value: String(error) };
}
