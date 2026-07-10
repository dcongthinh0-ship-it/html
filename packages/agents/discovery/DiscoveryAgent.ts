import type { CandidateSource, ProjectRequest } from "@hot-explainer/shared";
import {
  GalleryDlProvider,
  YouTubeDataProvider,
  YtDlpUniversalProvider,
  YtDlpYouTubeProvider
} from "@hot-explainer/sources";
import {
  LegacySourceSearchProviderAdapter,
  MultiSocialDiscoveryAgent,
  SocialProviderRegistry,
  createPublicSocialProviders,
  type SocialDiscoveryResult
} from "@hot-explainer/social-discovery";

export interface DiscoveryAgentResult {
  candidates: CandidateSource[];
  providers: ReturnType<SocialProviderRegistry["capabilityRegistry"]>;
  fallback: boolean;
  internal: SocialDiscoveryResult["internal"];
  error?: string;
}

export function createDefaultSocialDiscoveryAgent() {
  const registry = new SocialProviderRegistry([
    ...createPublicSocialProviders(),
    new LegacySourceSearchProviderAdapter(new YtDlpYouTubeProvider(), "youtube"),
    new LegacySourceSearchProviderAdapter(new YouTubeDataProvider(), "youtube"),
    new LegacySourceSearchProviderAdapter(new YtDlpUniversalProvider(), "web"),
    new LegacySourceSearchProviderAdapter(new GalleryDlProvider(), "web")
  ]);
  return new MultiSocialDiscoveryAgent(registry, { providerTimeoutMs: 10_000, maxCandidates: 20 });
}

export async function discoverCandidates(request: ProjectRequest): Promise<DiscoveryAgentResult> {
  const agent = createDefaultSocialDiscoveryAgent();
  try {
    const result = await agent.discover(request, { maxCandidates: 20 });
    return {
      candidates: result.candidates,
      providers: agent.registry.capabilityRegistry(),
      fallback: false,
      internal: result.internal
    };
  } catch (error) {
    return {
      candidates: [],
      providers: agent.registry.capabilityRegistry(),
      fallback: true,
      error: error instanceof Error ? error.message : String(error),
      internal: {
        providerDiagnostics: [],
        rejectedCandidates: [],
        deduplication: { inputCount: 0, outputCount: 0, duplicateCount: 0, crossPostCount: 0 },
        generatedAt: new Date().toISOString()
      }
    };
  }
}
