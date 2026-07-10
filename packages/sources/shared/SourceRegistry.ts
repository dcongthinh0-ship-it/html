import type { CandidateSource, ProjectRequest } from "@hot-explainer/shared";
import { GalleryDlProvider } from "../universal/GalleryDlProvider";
import { YtDlpUniversalProvider } from "../universal/YtDlpUniversalProvider";
import { YouTubeDataProvider } from "../youtube/YouTubeDataProvider";
import { YtDlpYouTubeProvider } from "../youtube/YtDlpYouTubeProvider";
import type { SourceSearchProvider } from "./SourceTypes";

export class SourceRegistry {
  private providers: SourceSearchProvider[];

  constructor(providers: SourceSearchProvider[] = [new YtDlpUniversalProvider(), new GalleryDlProvider(), new YtDlpYouTubeProvider(), new YouTubeDataProvider()]) {
    this.providers = providers;
  }

  configuredProviders() {
    return this.providers.filter((provider) => provider.isConfigured());
  }

  async search(request: ProjectRequest, maxCandidates = 20): Promise<CandidateSource[]> {
    const enabled = this.configuredProviders();
    const results = await Promise.allSettled(
      enabled.map(async (provider) => ({
        provider: provider.id,
        candidates: await provider.search({
          request,
          maxCandidates
        })
      }))
    );
    return dedupeCandidates(
      results
        .flatMap((result) => (result.status === "fulfilled" ? result.value.candidates : []))
        .sort((a, b) => b.trend_score - a.trend_score)
    ).slice(0, maxCandidates);
  }

  capabilities() {
    return this.providers.map((provider) => ({
      id: provider.id,
      label: provider.label,
      configured: provider.isConfigured()
    }));
  }
}

function dedupeCandidates(candidates: CandidateSource[]) {
  const seen = new Set<string>();
  const deduped: CandidateSource[] = [];
  for (const candidate of candidates) {
    const key = candidate.url || candidate.id;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(candidate);
  }
  return deduped;
}
