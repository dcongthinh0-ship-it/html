import {
  AgentRegistry,
  LegacyAgentAdapter,
  type AgentContext,
  type AgentDefinition
} from "@hot-explainer/agent-runtime";
import {
  SkillRegistry,
  type SkillDefinition
} from "@hot-explainer/skill-runtime";
import {
  CATALOG_AGENT_SPECS,
  type CatalogAgentId,
  type CatalogAgentMetadata,
  type CatalogAgentSpec
} from "./catalog";

/**
 * Adapter boundary for an existing local function. The caller owns any input or
 * output normalization needed by the legacy implementation. Returning raw data
 * is intentional: agent-runtime remains the single structured-output validator.
 */
export type CatalogFallbackExecutor = (
  input: unknown,
  context: AgentContext
) => Promise<unknown> | unknown;

export interface CreateDefaultAgentRegistryOptions {
  readonly fallbackExecutors?: Partial<Record<CatalogAgentId, CatalogFallbackExecutor>>;
}

export function createCatalogAgentDefinition(
  spec: CatalogAgentSpec,
  fallbackExecutor?: CatalogFallbackExecutor
): AgentDefinition {
  const executor = fallbackExecutor ?? spec.safeFallback;
  const executionMode = fallbackExecutor ? "injected-fallback" : "safe-fallback";

  return LegacyAgentAdapter.wrap<unknown, unknown>(
    {
      id: spec.id,
      version: spec.version,
      name: spec.name,
      description: spec.description,
      inputSchema: spec.inputSchema,
      outputSchema: spec.outputSchema,
      metadata: spec.metadata as unknown as Readonly<Record<string, unknown>>,
      decorateResult: () => ({
        usage: {
          inputTokens: 0,
          outputTokens: 0,
          modelCalls: 0,
          toolCalls: 0,
          estimatedCostUsd: 0
        },
        warnings: executionMode === "safe-fallback"
          ? [`${spec.name} is using its deterministic safe fallback; no model or network call was made.`]
          : [],
        metadata: { executionMode }
      })
    },
    executor
  );
}

export function createDefaultAgentRegistry(
  options: CreateDefaultAgentRegistryOptions = {}
): AgentRegistry {
  const registry = new AgentRegistry();
  for (const spec of CATALOG_AGENT_SPECS) {
    registry.register(createCatalogAgentDefinition(spec, options.fallbackExecutors?.[spec.id]));
  }
  return registry;
}

export function createDefaultSkillDefinitions(): readonly SkillDefinition[] {
  return Object.freeze(CATALOG_AGENT_SPECS.map(createSkillDefinition));
}

export function createDefaultSkillRegistry(): SkillRegistry {
  const registry = new SkillRegistry();
  for (const definition of createDefaultSkillDefinitions()) registry.register(definition);
  return registry;
}

function createSkillDefinition(spec: CatalogAgentSpec): SkillDefinition {
  const metadata = spec.metadata as CatalogAgentMetadata;
  return {
    id: metadata.skill.id,
    version: metadata.skill.version,
    name: `${spec.name} Skill`,
    description: spec.description,
    instructions: spec.instructions,
    inputSchema: spec.inputSchema,
    outputSchema: spec.outputSchema,
    requiredTools: spec.requiredTools,
    agentCompatibility: [spec.id],
    evaluationRubric: {
      minimumPassingScore: metadata.quality.minimumScore,
      criteria: metadata.quality.dimensions.map((dimension) => ({
        id: dimension,
        description: `${spec.name} output must satisfy ${dimension}.`,
        weight: 1,
        minimumScore: metadata.quality.minimumScore
      }))
    }
  };
}
