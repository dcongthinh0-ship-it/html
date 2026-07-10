import type { CandidateSource, ProjectRequest } from "@hot-explainer/shared";

export type SocialPlatform =
  | "youtube"
  | "tiktok"
  | "instagram"
  | "x"
  | "bilibili"
  | "douyin"
  | "github"
  | "product-hunt"
  | "hacker-news"
  | "web";

export type ProviderOperation = "search" | "direct-link" | "metadata" | "transcript" | "comments";

export interface ProviderCapabilities {
  search: boolean;
  directLinkInspection: boolean;
  metadataEnrichment: boolean;
  transcript: boolean;
  comments: boolean;
}

export interface ProviderCapabilityDescriptor {
  platform: SocialPlatform;
  label: string;
  aliases: readonly string[];
  hostnames: readonly string[];
  capabilities: ProviderCapabilities;
  credibilityBaseline: number;
  defaultCopyrightRisk: number;
}

export interface ProviderMetrics {
  views?: number;
  likes?: number;
  comments?: number;
  shares?: number;
}

export interface ProviderSignals {
  relevance?: number;
  credibility?: number;
  domesticPotential?: number;
  animationPotential?: number;
  copyrightRisk?: number;
}

export interface ProviderCandidate {
  id?: string;
  title: string;
  url: string;
  platform?: SocialPlatform | string;
  author?: string;
  publishedAt?: string;
  description?: string;
  tags?: string[];
  metrics?: ProviderMetrics;
  signals?: ProviderSignals;
  contentFingerprint?: string;
  rationale?: string;
  domesticPotentialText?: string;
  animationPotentialText?: string;
  copyrightRiskReason?: string;
}

export interface ProviderSearchInput {
  request: ProjectRequest;
  query: string;
  maxCandidates: number;
}

export interface DirectLinkInput {
  request: ProjectRequest;
  url: string;
}

export interface ProviderExecutionContext {
  signal: AbortSignal;
  asOf: Date;
  timeoutMs: number;
}

export interface TranscriptPayload {
  language?: string;
  text: string;
  segments?: Array<{ start: number; end: number; text: string }>;
}

export interface CommentPayload {
  comments: Array<{
    id?: string;
    author?: string;
    text: string;
    likes?: number;
    publishedAt?: string;
  }>;
  nextCursor?: string;
}

/**
 * Network access stays behind provider implementations. The discovery engine only
 * coordinates these transport-neutral operations and can therefore be tested
 * without making real requests.
 */
export interface SocialDiscoveryProvider {
  readonly id: string;
  readonly label: string;
  readonly platform: SocialPlatform;
  isConfigured(): boolean;
  canHandleUrl?(url: string): boolean;
  search?(input: ProviderSearchInput, context: ProviderExecutionContext): Promise<ProviderCandidate[]>;
  inspectDirectLink?(input: DirectLinkInput, context: ProviderExecutionContext): Promise<ProviderCandidate>;
  enrichMetadata?(candidate: ProviderCandidate, context: ProviderExecutionContext): Promise<Partial<ProviderCandidate>>;
  fetchTranscript?(candidate: ProviderCandidate, context: ProviderExecutionContext): Promise<TranscriptPayload>;
  fetchComments?(candidate: ProviderCandidate, context: ProviderExecutionContext): Promise<CommentPayload>;
}

export type ProviderDiagnosticStatus = "success" | "failed" | "timeout" | "not-configured" | "skipped";

export interface ProviderDiagnostic {
  providerId: string;
  platform: SocialPlatform;
  operation: ProviderOperation;
  status: ProviderDiagnosticStatus;
  durationMs: number;
  candidateCount: number;
  errorCode?: "PROVIDER_ERROR" | "PROVIDER_TIMEOUT" | "NOT_CONFIGURED" | "UNSUPPORTED_OPERATION";
}

export interface DiscoveryScoreBreakdown {
  relevance: number;
  freshness: number;
  engagementConfidence: number;
  credibility: number;
  domesticPotential: number;
  animationPotential: number;
  copyrightRisk: number;
  total: number;
}

export interface RankedSocialCandidate extends CandidateSource {
  canonical_url: string;
  discovery_score: number;
  score_breakdown: DiscoveryScoreBreakdown;
  metrics_confidence: number;
  metric_availability: {
    views: boolean;
    likes: boolean;
    comments: boolean;
  };
  is_direct_source: boolean;
  evidence: {
    provider_id: string;
    operation: "search" | "direct-link" | "creator-direct";
    retrieved_at: string;
  };
}

export interface RejectedCandidate {
  providerId: string;
  url: string;
  reason: "invalid-url" | "placeholder-url" | "unsafe-url" | "missing-title";
}

export interface SocialDiscoveryResult {
  candidates: RankedSocialCandidate[];
  /** Operational details are intentionally isolated from creator-facing candidates. */
  internal: {
    providerDiagnostics: ProviderDiagnostic[];
    rejectedCandidates: RejectedCandidate[];
    deduplication: {
      inputCount: number;
      outputCount: number;
      duplicateCount: number;
      crossPostCount: number;
    };
    generatedAt: string;
  };
}

export interface ProviderOperationResult<T> {
  data?: T;
  internal: {
    diagnostic: ProviderDiagnostic;
  };
}

export interface DiscoveryRunOptions {
  maxCandidates?: number;
  asOf?: Date;
}

export interface MultiSocialDiscoveryOptions {
  providerTimeoutMs?: number;
  maxCandidates?: number;
  clock?: () => Date;
}

export interface PreparedCandidate extends ProviderCandidate {
  canonicalUrl: string;
  providerId: string;
  resolvedPlatform: SocialPlatform;
  operation: "search" | "direct-link" | "creator-direct";
  retrievedAt: string;
  isDirectSource: boolean;
  providerCredibilityBaseline: number;
  providerCopyrightRisk: number;
}
