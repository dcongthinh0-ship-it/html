import { canonicalizeSocialUrl } from "./canonicalize";
import type { PreparedCandidate, ProviderCandidate, RejectedCandidate, SocialPlatform } from "./types";

const PLACEHOLDER_HOSTS = new Set(["example.com", "example.org", "example.net"]);
const PLACEHOLDER_LABELS = new Set(["placeholder", "dummy", "fake", "invalid"]);

export interface EvidenceContext {
  providerId: string;
  platform: SocialPlatform;
  operation: "search" | "direct-link" | "creator-direct";
  retrievedAt: string;
  isDirectSource: boolean;
  credibilityBaseline: number;
  defaultCopyrightRisk: number;
}

export function applyProductionEvidenceGate(
  candidate: ProviderCandidate,
  context: EvidenceContext
): { accepted: true; candidate: PreparedCandidate } | { accepted: false; rejected: RejectedCandidate } {
  if (!candidate.title?.trim()) return rejected(context.providerId, candidate.url, "missing-title");
  const canonicalUrl = canonicalizeSocialUrl(candidate.url);
  if (!canonicalUrl) return rejected(context.providerId, candidate.url, "invalid-url");

  const parsed = new URL(canonicalUrl);
  const hostname = parsed.hostname.toLowerCase().replace(/^www\./, "");
  if (isPlaceholderHost(hostname)) return rejected(context.providerId, candidate.url, "placeholder-url");
  if (isUnsafeHost(hostname)) return rejected(context.providerId, candidate.url, "unsafe-url");

  return {
    accepted: true,
    candidate: {
      ...candidate,
      title: candidate.title.trim(),
      canonicalUrl,
      providerId: context.providerId,
      resolvedPlatform: context.platform,
      operation: context.operation,
      retrievedAt: context.retrievedAt,
      isDirectSource: context.isDirectSource,
      providerCredibilityBaseline: context.credibilityBaseline,
      providerCopyrightRisk: context.defaultCopyrightRisk
    }
  };
}

function isPlaceholderHost(hostname: string): boolean {
  if (PLACEHOLDER_HOSTS.has(hostname)) return true;
  if ([...PLACEHOLDER_HOSTS].some((host) => hostname.endsWith(`.${host}`))) return true;
  if (/\.(?:invalid|test|example|localhost)$/.test(hostname)) return true;
  return hostname.split(".").some((label) => PLACEHOLDER_LABELS.has(label));
}

function isUnsafeHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "0.0.0.0" || hostname === "127.0.0.1" || hostname === "::1";
}

function rejected(providerId: string, url: string, reason: RejectedCandidate["reason"]) {
  return { accepted: false as const, rejected: { providerId, url, reason } };
}
