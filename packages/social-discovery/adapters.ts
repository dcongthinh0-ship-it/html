import type { CandidateSource } from "@hot-explainer/shared";
import type { SourceSearchInput, SourceSearchProvider } from "@hot-explainer/sources";
import type { MultiSocialDiscoveryAgent } from "./engine";
import type { ProviderCandidate, SocialDiscoveryProvider, SocialPlatform } from "./types";

/** Makes an existing SourceSearchProvider usable by the new multi-social engine. */
export class LegacySourceSearchProviderAdapter implements SocialDiscoveryProvider {
  readonly id: string;
  readonly label: string;

  constructor(
    private readonly legacy: SourceSearchProvider,
    readonly platform: SocialPlatform = "web"
  ) {
    this.id = `legacy:${legacy.id}`;
    this.label = legacy.label;
  }

  isConfigured(): boolean {
    return this.legacy.isConfigured();
  }

  async search(input: Parameters<NonNullable<SocialDiscoveryProvider["search"]>>[0]): Promise<ProviderCandidate[]> {
    const candidates = await this.legacy.search({ request: input.request, maxCandidates: input.maxCandidates });
    return candidates.map(fromLegacyCandidate);
  }

  canHandleUrl(url: string) {
    try {
      return new URL(url).protocol.startsWith("http");
    } catch {
      return false;
    }
  }

  async inspectDirectLink(input: Parameters<NonNullable<SocialDiscoveryProvider["inspectDirectLink"]>>[0]): Promise<ProviderCandidate> {
    const candidates = await this.legacy.search({
      request: { ...input.request, topic: input.url, source_url: input.url },
      maxCandidates: 1
    });
    if (!candidates[0]) throw new Error(`${this.legacy.id} could not inspect the direct link`);
    return fromLegacyCandidate(candidates[0]);
  }
}

/** Makes the new engine look like the old provider so SourceRegistry/DiscoveryAgent can adopt it incrementally. */
export class MultiSocialSourceSearchProvider implements SourceSearchProvider {
  readonly id = "multi-social-discovery";
  readonly label = "Multi-social discovery agent";

  constructor(private readonly agent: MultiSocialDiscoveryAgent) {}

  isConfigured(): boolean {
    return this.agent.registry.list().some((provider) => this.agent.registry.isConfigured(provider));
  }

  async search(input: SourceSearchInput): Promise<CandidateSource[]> {
    const result = await this.agent.discover(input.request, { maxCandidates: input.maxCandidates });
    return result.candidates;
  }
}

function fromLegacyCandidate(candidate: CandidateSource): ProviderCandidate {
  return {
    id: candidate.id,
    title: candidate.title,
    url: candidate.url,
    platform: candidate.platform,
    author: candidate.channel_or_author,
    publishedAt: candidate.published_at,
    description: candidate.description,
    tags: candidate.tags,
    metrics: {
      views: candidate.views,
      likes: candidate.likes,
      comments: candidate.comments_count
    },
    signals: {
      relevance: normalizeTrendScore(candidate.trend_score),
      copyrightRisk: candidate.risk_level === "high" ? 0.9 : candidate.risk_level === "medium" ? 0.55 : 0.2
    },
    rationale: candidate.why_candidate,
    domesticPotentialText: candidate.domestic_potential,
    animationPotentialText: candidate.animation_potential,
    copyrightRiskReason: candidate.risk_reason
  };
}

function normalizeTrendScore(value: number): number {
  if (!Number.isFinite(value)) return 0.5;
  return Math.max(0, Math.min(1, value > 1 ? value / 100 : value));
}
