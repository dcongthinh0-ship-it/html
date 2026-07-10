import type { ProjectRequest } from "@hot-explainer/shared";
import { dedupePreparedCandidates } from "./dedupe";
import { applyProductionEvidenceGate, type EvidenceContext } from "./evidence";
import { rankCandidates } from "./ranking";
import { inferSocialPlatform, SocialProviderRegistry } from "./registry";
import type {
  CommentPayload,
  DiscoveryRunOptions,
  DirectLinkInput,
  MultiSocialDiscoveryOptions,
  PreparedCandidate,
  ProviderCandidate,
  ProviderDiagnostic,
  ProviderExecutionContext,
  ProviderOperation,
  ProviderOperationResult,
  ProviderSearchInput,
  RejectedCandidate,
  SocialDiscoveryProvider,
  SocialDiscoveryResult,
  TranscriptPayload
} from "./types";

interface ProviderCandidateBatch {
  provider: SocialDiscoveryProvider;
  operation: "search" | "direct-link";
  candidates: ProviderCandidate[];
}

interface ExecutionResult<T> {
  value?: T;
  diagnostic: ProviderDiagnostic;
}

export class MultiSocialDiscoveryAgent {
  private readonly providerTimeoutMs: number;
  private readonly defaultMaxCandidates: number;
  private readonly clock: () => Date;

  constructor(
    readonly registry: SocialProviderRegistry = new SocialProviderRegistry(),
    options: MultiSocialDiscoveryOptions = {}
  ) {
    this.providerTimeoutMs = positiveInteger(options.providerTimeoutMs, 8_000);
    this.defaultMaxCandidates = positiveInteger(options.maxCandidates, 20);
    this.clock = options.clock ?? (() => new Date());
  }

  async discover(request: ProjectRequest, options: DiscoveryRunOptions = {}): Promise<SocialDiscoveryResult> {
    const asOf = options.asOf ?? this.clock();
    const maxCandidates = positiveInteger(options.maxCandidates, this.defaultMaxCandidates);
    const requestedPlatforms = this.registry.requestedPlatforms(request.source_platforms);

    const searchRuns = this.searchRuns(request, requestedPlatforms, maxCandidates, asOf);
    const directRuns = request.source_url ? this.directLinkRuns(request, request.source_url, asOf) : Promise.resolve([]);
    const [searchResults, directResults] = await Promise.all([searchRuns, directRuns]);
    const executions = [...searchResults, ...directResults];
    const diagnostics = executions.map((item) => item.diagnostic);
    const batches = executions.flatMap((item) => (item.batch ? [item.batch] : []));

    const rejectedCandidates: RejectedCandidate[] = [];
    const prepared: PreparedCandidate[] = [];
    for (const batch of batches) {
      const descriptor = this.registry.descriptor(batch.provider.platform);
      for (const candidate of batch.candidates) {
        const gated = applyProductionEvidenceGate(candidate, {
          providerId: batch.provider.id,
          platform: batch.provider.platform,
          operation: batch.operation,
          retrievedAt: asOf.toISOString(),
          isDirectSource: batch.operation === "direct-link",
          credibilityBaseline: descriptor.credibilityBaseline,
          defaultCopyrightRisk: descriptor.defaultCopyrightRisk
        });
        if (gated.accepted) prepared.push(gated.candidate);
        else rejectedCandidates.push(gated.rejected);
      }
    }

    if (request.source_url) {
      const creatorSource = this.creatorDirectSource(request, request.source_url, asOf);
      if (creatorSource.accepted) prepared.push(creatorSource.candidate);
      else if (!rejectedCandidates.some((item) => item.url === creatorSource.rejected.url)) rejectedCandidates.push(creatorSource.rejected);
    }

    const deduplicated = dedupePreparedCandidates(prepared);
    const candidates = selectPlatformDiverseCandidates(rankCandidates(deduplicated.candidates, request, asOf), maxCandidates);
    return {
      candidates,
      internal: {
        providerDiagnostics: diagnostics,
        rejectedCandidates,
        deduplication: {
          inputCount: prepared.length,
          outputCount: deduplicated.candidates.length,
          duplicateCount: deduplicated.duplicateCount,
          crossPostCount: deduplicated.crossPostCount
        },
        generatedAt: asOf.toISOString()
      }
    };
  }

  async enrichMetadata(
    providerId: string,
    candidate: ProviderCandidate,
    options: DiscoveryRunOptions = {}
  ): Promise<ProviderOperationResult<ProviderCandidate>> {
    const provider = this.requireProvider(providerId);
    if (!provider.enrichMetadata) return unsupported<ProviderCandidate>(provider, "metadata");
    const result = await this.execute(provider, "metadata", options.asOf ?? this.clock(), (context) => provider.enrichMetadata!(candidate, context));
    return {
      data: result.value ? { ...candidate, ...result.value } : undefined,
      internal: { diagnostic: result.diagnostic }
    };
  }

  async fetchTranscript(
    providerId: string,
    candidate: ProviderCandidate,
    options: DiscoveryRunOptions = {}
  ): Promise<ProviderOperationResult<TranscriptPayload>> {
    const provider = this.requireProvider(providerId);
    if (!provider.fetchTranscript) return unsupported<TranscriptPayload>(provider, "transcript");
    const result = await this.execute(provider, "transcript", options.asOf ?? this.clock(), (context) => provider.fetchTranscript!(candidate, context));
    return { data: result.value, internal: { diagnostic: result.diagnostic } };
  }

  async fetchComments(
    providerId: string,
    candidate: ProviderCandidate,
    options: DiscoveryRunOptions = {}
  ): Promise<ProviderOperationResult<CommentPayload>> {
    const provider = this.requireProvider(providerId);
    if (!provider.fetchComments) return unsupported<CommentPayload>(provider, "comments");
    const result = await this.execute(provider, "comments", options.asOf ?? this.clock(), (context) => provider.fetchComments!(candidate, context));
    return { data: result.value, internal: { diagnostic: result.diagnostic } };
  }

  private async searchRuns(
    request: ProjectRequest,
    requestedPlatforms: ReturnType<SocialProviderRegistry["requestedPlatforms"]>,
    maxCandidates: number,
    asOf: Date
  ): Promise<Array<{ diagnostic: ProviderDiagnostic; batch?: ProviderCandidateBatch }>> {
    const tasks: Array<Promise<{ diagnostic: ProviderDiagnostic; batch?: ProviderCandidateBatch }>> = [];
    for (const platform of requestedPlatforms) {
      const registered = this.registry.list().filter((provider) => provider.platform === platform);
      const configured = registered.filter((provider) => this.registry.isConfigured(provider) && provider.search);
      if (!configured.length) {
        tasks.push(
          Promise.resolve({
            diagnostic: {
              providerId: registered[0]?.id ?? `platform:${platform}`,
              platform,
              operation: "search",
              status: "not-configured",
              durationMs: 0,
              candidateCount: 0,
              errorCode: "NOT_CONFIGURED"
            }
          })
        );
        continue;
      }

      for (const provider of configured) {
        const input: ProviderSearchInput = { request, query: request.topic, maxCandidates };
        tasks.push(
          this.execute(provider, "search", asOf, (context) => provider.search!(input, context)).then((result) => ({
            diagnostic: {
              ...result.diagnostic,
              candidateCount: Array.isArray(result.value) ? result.value.length : 0
            },
            batch: Array.isArray(result.value)
              ? { provider, operation: "search" as const, candidates: result.value }
              : undefined
          }))
        );
      }
    }
    return Promise.all(tasks);
  }

  private async directLinkRuns(
    request: ProjectRequest,
    url: string,
    asOf: Date
  ): Promise<Array<{ diagnostic: ProviderDiagnostic; batch?: ProviderCandidateBatch }>> {
    const providers = this.registry.providersForUrl(url);
    const input: DirectLinkInput = { request, url };
    if (!providers.length) {
      const platform = inferSocialPlatform(url);
      return [
        {
          diagnostic: {
            providerId: `platform:${platform}`,
            platform,
            operation: "direct-link",
            status: "not-configured",
            durationMs: 0,
            candidateCount: 0,
            errorCode: "NOT_CONFIGURED"
          }
        }
      ];
    }
    return Promise.all(
      providers.map((provider) =>
        this.execute(provider, "direct-link", asOf, (context) => provider.inspectDirectLink!(input, context)).then((result) => ({
          diagnostic: { ...result.diagnostic, candidateCount: result.value ? 1 : 0 },
          batch: result.value ? { provider, operation: "direct-link" as const, candidates: [result.value] } : undefined
        }))
      )
    );
  }

  private creatorDirectSource(request: ProjectRequest, url: string, asOf: Date) {
    const platform = inferSocialPlatform(url);
    const descriptor = this.registry.descriptor(platform);
    let hostname = "来源链接";
    try {
      hostname = new URL(url).hostname;
    } catch {
      // The production evidence gate returns the actionable rejection reason.
    }
    return applyProductionEvidenceGate(
      {
        title: `用户指定素材 · ${hostname}`,
        url,
        platform,
        author: hostname,
        description: "创作者提供的原始素材链接，将优先用于后续研究与事实核对。",
        tags: [request.topic, "direct-source"],
        metrics: {},
        signals: { relevance: 1, credibility: 0.55, copyrightRisk: descriptor.defaultCopyrightRisk },
        rationale: "这是创作者明确指定的原始素材。"
      },
      {
        providerId: "creator-link",
        platform,
        operation: "creator-direct",
        retrievedAt: asOf.toISOString(),
        isDirectSource: true,
        credibilityBaseline: 0.55,
        defaultCopyrightRisk: descriptor.defaultCopyrightRisk
      }
    );
  }

  private async execute<T>(
    provider: SocialDiscoveryProvider,
    operation: ProviderOperation,
    asOf: Date,
    run: (context: ProviderExecutionContext) => Promise<T>
  ): Promise<ExecutionResult<T>> {
    const startedAt = Date.now();
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new ProviderTimeoutError());
        }, this.providerTimeoutMs);
      });
      const value = await Promise.race([
        Promise.resolve().then(() => run({ signal: controller.signal, asOf, timeoutMs: this.providerTimeoutMs })),
        timeout
      ]);
      return {
        value,
        diagnostic: diagnostic(provider, operation, "success", Date.now() - startedAt)
      };
    } catch (error) {
      const timedOut = error instanceof ProviderTimeoutError;
      return {
        diagnostic: {
          ...diagnostic(provider, operation, timedOut ? "timeout" : "failed", Date.now() - startedAt),
          errorCode: timedOut ? "PROVIDER_TIMEOUT" : "PROVIDER_ERROR"
        }
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private requireProvider(providerId: string): SocialDiscoveryProvider {
    const provider = this.registry.get(providerId);
    if (!provider) throw new Error(`Unknown social discovery provider: ${providerId}`);
    return provider;
  }
}

function selectPlatformDiverseCandidates<T extends { platform: string; canonical_url: string }>(ranked: T[], maxCandidates: number): T[] {
  const platforms = new Set(ranked.map((candidate) => candidate.platform));
  if (platforms.size < 2) return ranked.slice(0, maxCandidates);
  const perPlatform = Math.max(2, Math.ceil(maxCandidates / 2));
  const counts = new Map<string, number>();
  const selected: T[] = [];
  const selectedUrls = new Set<string>();
  for (const candidate of ranked) {
    if ((counts.get(candidate.platform) ?? 0) >= perPlatform) continue;
    selected.push(candidate);
    selectedUrls.add(candidate.canonical_url);
    counts.set(candidate.platform, (counts.get(candidate.platform) ?? 0) + 1);
    if (selected.length === maxCandidates) return selected;
  }
  for (const candidate of ranked) {
    if (selectedUrls.has(candidate.canonical_url)) continue;
    selected.push(candidate);
    if (selected.length === maxCandidates) break;
  }
  return selected;
}

/** A descriptive alias for consumers that treat the implementation as an engine. */
export { MultiSocialDiscoveryAgent as SocialDiscoveryEngine };

class ProviderTimeoutError extends Error {}

function diagnostic(
  provider: SocialDiscoveryProvider,
  operation: ProviderOperation,
  status: ProviderDiagnostic["status"],
  durationMs: number
): ProviderDiagnostic {
  return { providerId: provider.id, platform: provider.platform, operation, status, durationMs, candidateCount: 0 };
}

function unsupported<T>(provider: SocialDiscoveryProvider, operation: ProviderOperation): ProviderOperationResult<T> {
  return {
    internal: {
      diagnostic: {
        providerId: provider.id,
        platform: provider.platform,
        operation,
        status: "skipped",
        durationMs: 0,
        candidateCount: 0,
        errorCode: "UNSUPPORTED_OPERATION"
      }
    }
  };
}

function positiveInteger(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}
