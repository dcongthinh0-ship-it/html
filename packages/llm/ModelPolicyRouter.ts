export type ModelCapability = "reasoning" | "research" | "writing" | "vision" | "structured-output" | "fast";
export type RoutingPreference = "economy" | "balanced" | "quality";

export interface ModelProfile {
  id: string;
  provider: string;
  model: string;
  capabilities: readonly ModelCapability[];
  quality: number;
  inputCostPerMillion: number;
  outputCostPerMillion: number;
  contextWindow: number;
  enabled?: boolean;
}

export interface ModelRouteRequest {
  requiredCapabilities: readonly ModelCapability[];
  preference?: RoutingPreference;
  estimatedInputTokens?: number;
  estimatedOutputTokens?: number;
  maxEstimatedCostUsd?: number;
}

export interface ModelRouteDecision {
  profile: ModelProfile;
  estimatedCostUsd: number;
  reason: string;
}

function estimatedCost(profile: ModelProfile, inputTokens: number, outputTokens: number) {
  return (inputTokens / 1_000_000) * profile.inputCostPerMillion + (outputTokens / 1_000_000) * profile.outputCostPerMillion;
}

export class ModelPolicyRouter {
  constructor(private readonly profiles: readonly ModelProfile[]) {
    const ids = profiles.map((profile) => profile.id);
    if (new Set(ids).size !== ids.length) throw new Error("Model profile ids must be unique");
  }

  route(request: ModelRouteRequest): ModelRouteDecision {
    const inputTokens = request.estimatedInputTokens ?? 2_000;
    const outputTokens = request.estimatedOutputTokens ?? 1_000;
    const preference = request.preference ?? "balanced";
    const candidates = this.profiles
      .filter((profile) => profile.enabled !== false)
      .filter((profile) => request.requiredCapabilities.every((capability) => profile.capabilities.includes(capability)))
      .map((profile) => ({ profile, estimatedCostUsd: estimatedCost(profile, inputTokens, outputTokens) }))
      .filter((candidate) => request.maxEstimatedCostUsd === undefined || candidate.estimatedCostUsd <= request.maxEstimatedCostUsd);

    if (!candidates.length) {
      throw new Error(`No model satisfies capabilities: ${request.requiredCapabilities.join(", ") || "general"}`);
    }

    candidates.sort((left, right) => {
      if (preference === "economy") return left.estimatedCostUsd - right.estimatedCostUsd || right.profile.quality - left.profile.quality;
      if (preference === "quality") return right.profile.quality - left.profile.quality || left.estimatedCostUsd - right.estimatedCostUsd;
      const leftScore = left.profile.quality / Math.max(left.estimatedCostUsd, 0.000001);
      const rightScore = right.profile.quality / Math.max(right.estimatedCostUsd, 0.000001);
      return rightScore - leftScore || right.profile.quality - left.profile.quality;
    });

    const selected = candidates[0];
    return {
      ...selected,
      reason: `${preference} policy selected ${selected.profile.id} for ${request.requiredCapabilities.join("+") || "general"}`
    };
  }
}
