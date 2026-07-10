import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ProjectRequest } from "@hot-explainer/shared";
import {
  MultiSocialDiscoveryAgent,
  MultiSocialSourceSearchProvider,
  LegacySourceSearchProviderAdapter,
  SOCIAL_PROVIDER_CAPABILITIES,
  SocialProviderRegistry,
  canonicalizeSocialUrl,
  type ProviderCandidate,
  type SocialDiscoveryProvider,
  type SocialPlatform
} from "./index";

const AS_OF = new Date("2026-07-10T00:00:00.000Z");

describe("MultiSocialDiscoveryAgent resilience", () => {
  it("publishes a capability contract for every target platform", () => {
    assert.deepEqual(
      SOCIAL_PROVIDER_CAPABILITIES.map((item) => item.platform),
      ["youtube", "tiktok", "instagram", "x", "bilibili", "douyin", "github", "product-hunt", "hacker-news", "web"]
    );
    assert.ok(SOCIAL_PROVIDER_CAPABILITIES.every((item) => item.capabilities.search && item.capabilities.directLinkInspection));
  });

  it("keeps useful candidates when another provider fails", async () => {
    const good = provider("youtube", {
      search: async () => [candidate("https://www.youtube.com/watch?v=good", "Useful result")]
    });
    const failed = provider("x", {
      search: async () => {
        throw new Error("upstream unavailable");
      }
    });
    const result = await agent([good, failed]).discover(request(["YouTube", "X"]));

    assert.equal(result.candidates.length, 1);
    assert.equal(result.internal.providerDiagnostics.find((item) => item.providerId === failed.id)?.status, "failed");
    assert.equal("providerDiagnostics" in result.candidates[0]!, false);
  });

  it("times out a slow provider without blocking the discovery run", async () => {
    const slow = provider("tiktok", {
      search: async () => new Promise<ProviderCandidate[]>(() => undefined)
    });
    const result = await agent([slow], 15).discover(request(["TikTok"]));

    assert.equal(result.candidates.length, 0);
    assert.equal(result.internal.providerDiagnostics[0]?.status, "timeout");
  });
});

describe("canonicalization and deduplication", () => {
  it("canonicalizes duplicate URLs and keeps one candidate", async () => {
    const youtube = provider("youtube", {
      search: async () => [
        candidate("https://youtu.be/abc123?utm_source=feed", "Same video"),
        candidate("https://www.youtube.com/watch?v=abc123&feature=share", "Same video")
      ]
    });
    const result = await agent([youtube]).discover(request(["YouTube"]));

    assert.equal(result.candidates.length, 1);
    assert.equal(result.candidates[0]?.canonical_url, "https://www.youtube.com/watch?v=abc123");
    assert.equal(result.internal.deduplication.duplicateCount, 1);
    assert.equal(canonicalizeSocialUrl("https://youtu.be/abc123?t=8"), "https://www.youtube.com/watch?v=abc123");
  });

  it("deduplicates an explicitly fingerprinted cross-post across platforms", async () => {
    const youtube = provider("youtube", {
      search: async () => [{ ...candidate("https://youtube.com/watch?v=one", "Launch demo"), contentFingerprint: "launch-demo-v1" }]
    });
    const bilibili = provider("bilibili", {
      search: async () => [{ ...candidate("https://bilibili.com/video/BV1xx", "Launch demo"), contentFingerprint: "launch-demo-v1" }]
    });
    const result = await agent([youtube, bilibili]).discover(request(["YouTube", "B站"]));

    assert.equal(result.candidates.length, 1);
    assert.equal(result.internal.deduplication.crossPostCount, 1);
  });
});

describe("direct links, evidence, and ranking", () => {
  it("routes a creator-provided direct link to provider inspection and prioritizes it", async () => {
    const instagram = provider("instagram", {
      search: async () => [candidate("https://instagram.com/reel/other", "Search result")],
      inspectDirectLink: async ({ url }) => candidate(url, "Creator source")
    });
    const result = await agent([instagram]).discover({
      ...request(["Instagram"]),
      source_url: "https://www.instagram.com/reel/Direct42/?utm_medium=copy_link"
    });

    assert.equal(result.candidates[0]?.title, "Creator source");
    assert.equal(result.candidates[0]?.canonical_url, "https://www.instagram.com/reel/Direct42");
    assert.equal(result.candidates[0]?.is_direct_source, true);
    assert.ok(result.internal.providerDiagnostics.some((item) => item.operation === "direct-link" && item.status === "success"));
  });

  it("penalizes stale material when the other signals are equal", async () => {
    const youtube = provider("youtube", {
      search: async () => [
        candidate("https://youtube.com/watch?v=stale", "AI workflow", { publishedAt: "2022-01-01T00:00:00.000Z" }),
        candidate("https://youtube.com/watch?v=fresh", "AI workflow", { publishedAt: "2026-07-08T00:00:00.000Z" })
      ]
    });
    const result = await agent([youtube]).discover(request(["YouTube"]));

    assert.match(result.candidates[0]?.url ?? "", /fresh/);
    assert.ok(result.candidates[0]!.score_breakdown.freshness > result.candidates[1]!.score_breakdown.freshness);
  });

  it("represents missing engagement metrics as low confidence instead of fabricated zeros", async () => {
    const github = provider("github", {
      search: async () => [
        candidate("https://github.com/acme/complete", "AI workflow complete", { metrics: { views: 90_000, likes: 4_000, comments: 250 } }),
        candidate("https://github.com/acme/missing", "AI workflow missing", { metrics: {} })
      ]
    });
    const result = await agent([github]).discover(request(["GitHub"]));
    const complete = result.candidates.find((item) => item.url.includes("complete"))!;
    const missing = result.candidates.find((item) => item.url.includes("missing"))!;

    assert.ok(complete.metrics_confidence > missing.metrics_confidence);
    assert.equal(missing.metrics_confidence, 0.2);
    assert.deepEqual(missing.metric_availability, { views: false, likes: false, comments: false });
    assert.ok(Number.isFinite(missing.discovery_score));
  });

  it("uses deterministic tie breakers so provider return order cannot change ranking", async () => {
    let reverse = false;
    const web = provider("web", {
      search: async () => {
        reverse = !reverse;
        const values = [
          candidate("https://news.example.cn/b", "AI workflow"),
          candidate("https://news.example.cn/a", "AI workflow")
        ];
        return reverse ? values.reverse() : values;
      }
    });
    const discovery = agent([web]);
    const first = await discovery.discover(request(["Web"]));
    const second = await discovery.discover(request(["Web"]));

    assert.deepEqual(first.candidates.map((item) => item.canonical_url), second.candidates.map((item) => item.canonical_url));
  });

  it("blocks example, placeholder, and invalid URLs at the production evidence gate", async () => {
    const web = provider("web", {
      search: async () => [
        candidate("https://example.com/fake", "Fake"),
        candidate("https://placeholder.invalid/item", "Placeholder"),
        candidate("not-a-url", "Invalid"),
        candidate("https://news.example.cn/verified", "Verified")
      ]
    });
    const result = await agent([web]).discover(request(["Web"]));

    assert.deepEqual(result.candidates.map((item) => item.title), ["Verified"]);
    assert.equal(result.internal.rejectedCandidates.length, 3);
  });

  it("adapts the engine to the legacy SourceSearchProvider contract", async () => {
    const web = provider("web", {
      search: async () => [candidate("https://news.example.cn/legacy", "Legacy-compatible result")]
    });
    const compatibilityProvider = new MultiSocialSourceSearchProvider(agent([web]));
    const candidates = await compatibilityProvider.search({ request: request(["Web"]), maxCandidates: 5 });

    assert.equal(compatibilityProvider.isConfigured(), true);
    assert.equal(candidates[0]?.title, "Legacy-compatible result");
    assert.equal("internal" in candidates[0]!, false);
  });

  it("keeps metadata, transcript, and comment operations independently callable", async () => {
    const rich: SocialDiscoveryProvider = {
      ...provider("youtube", { search: async () => [] }),
      enrichMetadata: async () => ({ description: "Enriched metadata" }),
      fetchTranscript: async () => ({ language: "en", text: "Transcript" }),
      fetchComments: async () => ({ comments: [{ id: "c1", text: "Useful comment" }] })
    };
    const discovery = agent([rich]);
    const raw = candidate("https://youtube.com/watch?v=ops", "Operations");

    const metadata = await discovery.enrichMetadata(rich.id, raw);
    const transcript = await discovery.fetchTranscript(rich.id, raw);
    const comments = await discovery.fetchComments(rich.id, raw);

    assert.equal(metadata.data?.description, "Enriched metadata");
    assert.equal(transcript.data?.text, "Transcript");
    assert.equal(comments.data?.comments[0]?.text, "Useful comment");
    assert.deepEqual(
      [metadata, transcript, comments].map((result) => result.internal.diagnostic.operation),
      ["metadata", "transcript", "comments"]
    );
  });

  it("can wrap an old SourceSearchProvider for incremental migration", async () => {
    const legacy = new LegacySourceSearchProviderAdapter(
      {
        id: "old-youtube",
        label: "Old YouTube",
        isConfigured: () => true,
        search: async () => [legacyCandidate("https://youtube.com/watch?v=legacy-source")]
      },
      "youtube"
    );
    const result = await agent([legacy]).discover(request(["YouTube"]));

    assert.equal(result.candidates[0]?.source, "legacy:old-youtube");
    assert.equal(result.candidates[0]?.title, "Legacy source");
  });
});

function agent(providers: SocialDiscoveryProvider[], timeoutMs = 100) {
  return new MultiSocialDiscoveryAgent(new SocialProviderRegistry(providers), {
    providerTimeoutMs: timeoutMs,
    clock: () => AS_OF
  });
}

function provider(
  platform: SocialPlatform,
  methods: Pick<SocialDiscoveryProvider, "search"> & Partial<Pick<SocialDiscoveryProvider, "inspectDirectLink">>
): SocialDiscoveryProvider {
  return {
    id: `mock-${platform}`,
    label: `Mock ${platform}`,
    platform,
    isConfigured: () => true,
    canHandleUrl: (url) => url.toLowerCase().includes(platform === "x" ? "x.com" : platform),
    ...methods
  };
}

function candidate(url: string, title: string, overrides: Partial<ProviderCandidate> = {}): ProviderCandidate {
  return {
    title,
    url,
    author: "Acme",
    publishedAt: "2026-07-08T00:00:00.000Z",
    description: "AI workflow research and product analysis",
    tags: ["AI", "workflow"],
    metrics: { views: 10_000, likes: 500, comments: 40 },
    signals: {
      relevance: 0.8,
      credibility: 0.8,
      domesticPotential: 0.7,
      animationPotential: 0.7,
      copyrightRisk: 0.2
    },
    ...overrides
  };
}

function request(sourcePlatforms: string[]): ProjectRequest {
  return {
    topic: "AI workflow",
    target_platform: "B站",
    duration: "5分钟",
    language: "中文",
    style: "技术解释",
    persona: "懂技术的朋友",
    time_range: "最近30天",
    source_platforms: sourcePlatforms,
    output_format: "landscape_16_9",
    full_animation: true
  };
}

function legacyCandidate(url: string) {
  return {
    id: "legacy-1",
    title: "Legacy source",
    url,
    platform: "youtube",
    source: "old-youtube",
    channel_or_author: "Acme",
    published_at: "2026-07-08T00:00:00.000Z",
    views: 1_000,
    likes: 50,
    comments_count: 5,
    description: "Legacy source metadata",
    tags: ["AI"],
    trend_score: 80,
    why_candidate: "Relevant",
    domestic_potential: "High",
    animation_potential: "High",
    risk_level: "low" as const,
    risk_reason: "Use as research evidence"
  };
}
