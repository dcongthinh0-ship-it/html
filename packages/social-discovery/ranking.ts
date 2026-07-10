import type { ProjectRequest } from "@hot-explainer/shared";
import type { DiscoveryScoreBreakdown, PreparedCandidate, RankedSocialCandidate } from "./types";

const TIME_WINDOW_DAYS: Record<ProjectRequest["time_range"], number> = {
  "最近7天": 7,
  "最近30天": 30,
  "最近90天": 90
};

export function rankCandidates(candidates: PreparedCandidate[], request: ProjectRequest, asOf: Date): RankedSocialCandidate[] {
  return candidates
    .map((candidate) => toRankedCandidate(candidate, request, asOf))
    .sort((left, right) => {
      if (left.is_direct_source !== right.is_direct_source) return left.is_direct_source ? -1 : 1;
      if (right.discovery_score !== left.discovery_score) return right.discovery_score - left.discovery_score;
      const urlOrder = left.canonical_url.localeCompare(right.canonical_url);
      return urlOrder || left.id.localeCompare(right.id);
    });
}

function toRankedCandidate(candidate: PreparedCandidate, request: ProjectRequest, asOf: Date): RankedSocialCandidate {
  const metricsConfidence = engagementConfidence(candidate);
  const breakdown: DiscoveryScoreBreakdown = {
    relevance: scoreRelevance(candidate, request.topic),
    freshness: scoreFreshness(candidate.publishedAt, asOf, TIME_WINDOW_DAYS[request.time_range]),
    engagementConfidence: metricsConfidence,
    credibility: clamp(candidate.signals?.credibility ?? candidate.providerCredibilityBaseline),
    domesticPotential: clamp(candidate.signals?.domesticPotential ?? 0.5),
    animationPotential: clamp(candidate.signals?.animationPotential ?? 0.5),
    copyrightRisk: clamp(candidate.signals?.copyrightRisk ?? candidate.providerCopyrightRisk),
    total: 0
  };
  breakdown.total = round(
    breakdown.relevance * 0.24 +
      breakdown.freshness * 0.15 +
      breakdown.engagementConfidence * 0.14 +
      breakdown.credibility * 0.15 +
      breakdown.domesticPotential * 0.13 +
      breakdown.animationPotential * 0.11 +
      (1 - breakdown.copyrightRisk) * 0.08
  );

  const riskLevel = breakdown.copyrightRisk >= 0.7 ? "high" : breakdown.copyrightRisk >= 0.4 ? "medium" : "low";
  return {
    id: candidate.id?.trim() || `social_${stableHash(candidate.canonicalUrl)}`,
    title: candidate.title,
    url: candidate.canonicalUrl,
    canonical_url: candidate.canonicalUrl,
    platform: candidate.resolvedPlatform,
    source: candidate.providerId,
    channel_or_author: candidate.author ?? "",
    published_at: validIsoDate(candidate.publishedAt),
    views: nonNegative(candidate.metrics?.views),
    likes: nonNegative(candidate.metrics?.likes),
    comments_count: nonNegative(candidate.metrics?.comments),
    description: candidate.description ?? "",
    tags: candidate.tags ?? [],
    trend_score: Math.round(breakdown.total * 100),
    why_candidate: candidate.rationale ?? reasonFromScores(breakdown),
    domestic_potential: candidate.domesticPotentialText ?? potentialText("国内受众适配", breakdown.domesticPotential),
    animation_potential: candidate.animationPotentialText ?? potentialText("动画表达", breakdown.animationPotential),
    risk_level: riskLevel,
    risk_reason: candidate.copyrightRiskReason ?? riskText(breakdown.copyrightRisk),
    discovery_score: breakdown.total,
    score_breakdown: breakdown,
    metrics_confidence: metricsConfidence,
    metric_availability: {
      views: isObservedMetric(candidate.metrics?.views),
      likes: isObservedMetric(candidate.metrics?.likes),
      comments: isObservedMetric(candidate.metrics?.comments)
    },
    is_direct_source: candidate.isDirectSource,
    evidence: {
      provider_id: candidate.providerId,
      operation: candidate.operation,
      retrieved_at: candidate.retrievedAt
    }
  };
}

function scoreRelevance(candidate: PreparedCandidate, query: string): number {
  if (candidate.signals?.relevance !== undefined) return clamp(candidate.signals.relevance);
  const tokens = tokenize(query);
  if (!tokens.length) return 0.5;
  const haystack = tokenize([candidate.title, candidate.description ?? "", ...(candidate.tags ?? [])].join(" "));
  const matched = tokens.filter((token) => haystack.some((value) => value.includes(token) || token.includes(value))).length;
  return round(0.25 + (matched / tokens.length) * 0.75);
}

function scoreFreshness(publishedAt: string | undefined, asOf: Date, windowDays: number): number {
  if (!publishedAt) return 0.35;
  const published = new Date(publishedAt);
  if (Number.isNaN(published.getTime())) return 0.35;
  const ageDays = (asOf.getTime() - published.getTime()) / 86_400_000;
  if (ageDays < -1) return 0.4;
  return round(clamp(1 - Math.max(0, ageDays) / (windowDays * 1.5)));
}

function engagementConfidence(candidate: PreparedCandidate): number {
  const values = [candidate.metrics?.views, candidate.metrics?.likes, candidate.metrics?.comments];
  const present = values.filter((value) => typeof value === "number" && Number.isFinite(value) && value >= 0).length;
  if (present === 0) return 0.2;
  const completeness = present / values.length;
  const reach = Math.log10(1 + Math.max(0, candidate.metrics?.views ?? 0)) / 7;
  const interaction = Math.log10(1 + Math.max(0, (candidate.metrics?.likes ?? 0) + (candidate.metrics?.comments ?? 0))) / 6;
  return round(clamp(0.2 + completeness * 0.5 + clamp(reach) * 0.18 + clamp(interaction) * 0.12));
}

function tokenize(value: string): string[] {
  return value.normalize("NFKC").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((token) => token.length > 1);
}

function reasonFromScores(scores: DiscoveryScoreBreakdown): string {
  const strengths = [
    [scores.relevance, "主题相关"],
    [scores.freshness, "发布时间较新"],
    [scores.credibility, "来源可信"],
    [scores.domesticPotential, "适合中文受众"],
    [scores.animationPotential, "适合动画化表达"]
  ] as const;
  return [...strengths].sort((a, b) => b[0] - a[0]).slice(0, 2).map((item) => item[1]).join("，");
}

function potentialText(label: string, score: number): string {
  return `${label}${score >= 0.75 ? "高" : score >= 0.5 ? "中等" : "较低"}`;
}

function riskText(score: number): string {
  if (score >= 0.7) return "原始内容复用风险较高，建议仅作为研究线索并重新组织表达。";
  if (score >= 0.4) return "建议核对授权范围，仅引用必要事实并保留来源。";
  return "可作为研究线索使用，仍需在发布前核对来源与授权。";
}

function stableHash(value: string): string {
  let hash = 2_166_136_261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  return (hash >>> 0).toString(36);
}

function validIsoDate(value: string | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

function nonNegative(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
}

function isObservedMetric(value: number | undefined): boolean {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function clamp(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function round(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}
