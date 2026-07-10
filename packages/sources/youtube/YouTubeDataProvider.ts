import type { CandidateSource } from "@hot-explainer/shared";
import type { SourceSearchInput, SourceSearchProvider } from "../shared/SourceTypes";

interface YouTubeSearchItem {
  id?: { videoId?: string };
  snippet?: {
    title?: string;
    description?: string;
    channelTitle?: string;
    publishedAt?: string;
    thumbnails?: Record<string, { url?: string }>;
  };
}

interface YouTubeVideoItem {
  id: string;
  statistics?: {
    viewCount?: string;
    likeCount?: string;
    commentCount?: string;
  };
  snippet?: {
    tags?: string[];
  };
}

export class YouTubeDataProvider implements SourceSearchProvider {
  readonly id = "youtube";
  readonly label = "YouTube";

  constructor(private apiKey = process.env.YOUTUBE_API_KEY) {}

  isConfigured() {
    return Boolean(this.apiKey);
  }

  async search(input: SourceSearchInput): Promise<CandidateSource[]> {
    if (!this.apiKey) return [];

    const publishedAfter = toPublishedAfter(input.request.time_range);
    const params = new URLSearchParams({
      key: this.apiKey,
      part: "snippet",
      type: "video",
      q: input.request.topic,
      maxResults: String(Math.min(input.maxCandidates, 25)),
      order: "relevance",
      relevanceLanguage: "en",
      safeSearch: "moderate"
    });
    if (publishedAfter) params.set("publishedAfter", publishedAfter);

    const searchResponse = await fetch(`https://www.googleapis.com/youtube/v3/search?${params.toString()}`);
    if (!searchResponse.ok) {
      throw new Error(`YouTube search failed: ${searchResponse.status} ${await searchResponse.text()}`);
    }

    const searchData = (await searchResponse.json()) as { items?: YouTubeSearchItem[] };
    const videoIds = (searchData.items ?? []).map((item) => item.id?.videoId).filter((id): id is string => Boolean(id));
    const stats = await this.fetchVideoStats(videoIds);

    const candidates: CandidateSource[] = [];
    for (const [index, item] of (searchData.items ?? []).entries()) {
      const videoId = item.id?.videoId;
      if (!videoId) continue;
      const videoStats = stats.get(videoId);
      const views = Number(videoStats?.statistics?.viewCount ?? 0);
      const likes = Number(videoStats?.statistics?.likeCount ?? 0);
      const comments = Number(videoStats?.statistics?.commentCount ?? 0);
      const trendScore = scoreTrend(views, likes, comments, index);

      candidates.push({
        id: `yt_${videoId}`,
        title: decodeHtml(item.snippet?.title ?? "Untitled YouTube video"),
        url: `https://www.youtube.com/watch?v=${videoId}`,
        platform: "youtube",
        source: "YouTube Data API",
        channel_or_author: item.snippet?.channelTitle ?? "",
        published_at: item.snippet?.publishedAt ?? "",
        views,
        likes,
        comments_count: comments,
        description: item.snippet?.description ?? "",
        tags: videoStats?.snippet?.tags ?? [],
        trend_score: trendScore,
        why_candidate: "YouTube 搜索命中，具备可提取字幕、评论和元数据的研究价值。",
        domestic_potential: "可转译为中文观众关心的使用场景、成本、效率和风险判断。",
        animation_potential: "适合转成流程图、对比卡、时间线、产品界面 mock 或数据看板。",
        risk_level: "low",
        risk_reason: "仅把原视频作为研究来源，默认不搬运原画面。"
      });
    }

    return candidates;
  }

  private async fetchVideoStats(videoIds: string[]) {
    if (!videoIds.length || !this.apiKey) return new Map<string, YouTubeVideoItem>();
    const params = new URLSearchParams({
      key: this.apiKey,
      part: "snippet,statistics",
      id: videoIds.join(",")
    });
    const response = await fetch(`https://www.googleapis.com/youtube/v3/videos?${params.toString()}`);
    if (!response.ok) return new Map<string, YouTubeVideoItem>();
    const data = (await response.json()) as { items?: YouTubeVideoItem[] };
    return new Map((data.items ?? []).map((item) => [item.id, item]));
  }
}

function toPublishedAfter(timeRange: string) {
  const days = timeRange.includes("7") ? 7 : timeRange.includes("90") ? 90 : 30;
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

function scoreTrend(views: number, likes: number, comments: number, rank: number) {
  const raw = Math.log10(Math.max(views, 1)) * 12 + Math.log10(Math.max(likes, 1)) * 8 + Math.log10(Math.max(comments, 1)) * 6 - rank * 2;
  return Math.max(1, Math.min(99, Math.round(raw)));
}

function decodeHtml(value: string) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}
