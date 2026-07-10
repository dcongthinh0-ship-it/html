import type { PreparedCandidate, ProviderMetrics, ProviderSignals } from "./types";

export interface DedupeResult {
  candidates: PreparedCandidate[];
  duplicateCount: number;
  crossPostCount: number;
}

export function dedupePreparedCandidates(input: PreparedCandidate[]): DedupeResult {
  const byUrl = new Map<string, PreparedCandidate>();
  let duplicateCount = 0;
  for (const candidate of input) {
    const previous = byUrl.get(candidate.canonicalUrl);
    if (!previous) byUrl.set(candidate.canonicalUrl, candidate);
    else {
      byUrl.set(candidate.canonicalUrl, mergeCandidates(previous, candidate));
      duplicateCount += 1;
    }
  }

  const byCrossPost = new Map<string, PreparedCandidate>();
  const candidatesWithoutFingerprint: PreparedCandidate[] = [];
  let crossPostCount = 0;
  for (const candidate of byUrl.values()) {
    const key = crossPostKey(candidate);
    if (!key) {
      candidatesWithoutFingerprint.push(candidate);
      continue;
    }
    const previous = byCrossPost.get(key);
    if (!previous) byCrossPost.set(key, candidate);
    else if (key.startsWith("inferred:") && previous.resolvedPlatform === candidate.resolvedPlatform) {
      candidatesWithoutFingerprint.push(candidate);
    }
    else {
      byCrossPost.set(key, mergeCandidates(previous, candidate));
      crossPostCount += 1;
    }
  }

  return {
    candidates: [...byCrossPost.values(), ...candidatesWithoutFingerprint],
    duplicateCount,
    crossPostCount
  };
}

function crossPostKey(candidate: PreparedCandidate): string | null {
  if (candidate.contentFingerprint?.trim()) return `explicit:${normalize(candidate.contentFingerprint)}`;
  const title = normalize(candidate.title);
  const author = normalize(candidate.author ?? "");
  if (title.length < 18 || author.length < 2) return null;
  return `inferred:${author}:${title}`;
}

function mergeCandidates(left: PreparedCandidate, right: PreparedCandidate): PreparedCandidate {
  const preferred = candidateQuality(right) > candidateQuality(left) ? right : left;
  const other = preferred === left ? right : left;
  return {
    ...other,
    ...preferred,
    author: preferred.author || other.author,
    publishedAt: preferred.publishedAt || other.publishedAt,
    description: longer(preferred.description, other.description),
    tags: [...new Set([...(preferred.tags ?? []), ...(other.tags ?? [])])],
    metrics: mergeMetrics(preferred.metrics, other.metrics),
    signals: mergeSignals(preferred.signals, other.signals),
    contentFingerprint: preferred.contentFingerprint ?? other.contentFingerprint,
    operation: left.isDirectSource ? left.operation : right.isDirectSource ? right.operation : preferred.operation,
    isDirectSource: left.isDirectSource || right.isDirectSource
  };
}

function candidateQuality(candidate: PreparedCandidate): number {
  const metricCount = Object.values(candidate.metrics ?? {}).filter((value) => typeof value === "number").length;
  return (candidate.isDirectSource ? 100 : 0) + metricCount * 5 + (candidate.description?.length ?? 0) / 100;
}

function mergeMetrics(left: ProviderMetrics | undefined, right: ProviderMetrics | undefined): ProviderMetrics {
  return {
    views: maxDefined(left?.views, right?.views),
    likes: maxDefined(left?.likes, right?.likes),
    comments: maxDefined(left?.comments, right?.comments),
    shares: maxDefined(left?.shares, right?.shares)
  };
}

function mergeSignals(left: ProviderSignals | undefined, right: ProviderSignals | undefined): ProviderSignals {
  return {
    relevance: maxDefined(left?.relevance, right?.relevance),
    credibility: maxDefined(left?.credibility, right?.credibility),
    domesticPotential: maxDefined(left?.domesticPotential, right?.domesticPotential),
    animationPotential: maxDefined(left?.animationPotential, right?.animationPotential),
    copyrightRisk: maxDefined(left?.copyrightRisk, right?.copyrightRisk)
  };
}

function maxDefined(left: number | undefined, right: number | undefined): number | undefined {
  if (left === undefined) return right;
  if (right === undefined) return left;
  return Math.max(left, right);
}

function longer(left: string | undefined, right: string | undefined): string | undefined {
  return (left?.length ?? 0) >= (right?.length ?? 0) ? left : right;
}

function normalize(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/\b(?:youtube|tiktok|instagram|bilibili|douyin)\b/g, "").replace(/[^\p{L}\p{N}]+/gu, "");
}
