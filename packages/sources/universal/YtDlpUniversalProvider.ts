import type { CandidateSource } from "@hot-explainer/shared";
import type { SourceSearchInput, SourceSearchProvider } from "../shared/SourceTypes";
import { runJson } from "../shared/CommandUtils";
import { extractUrls, inferPlatformFromUrl, sanitizeSourceId } from "../shared/UrlUtils";

interface YtDlpInfo {
  id?: string;
  title?: string;
  description?: string;
  duration?: number;
  channel?: string;
  uploader?: string;
  uploader_id?: string;
  timestamp?: number;
  upload_date?: string;
  view_count?: number;
  like_count?: number;
  comment_count?: number;
  webpage_url?: string;
  original_url?: string;
  extractor?: string;
  extractor_key?: string;
  tags?: string[];
}

export class YtDlpUniversalProvider implements SourceSearchProvider {
  readonly id = "universal-yt-dlp-url";
  readonly label = "多平台链接解析";

  constructor(private binary = process.env.YT_DLP_BIN || "yt-dlp") {}

  isConfigured() {
    return true;
  }

  async search(input: SourceSearchInput): Promise<CandidateSource[]> {
    const urls = extractUrls([input.request.topic, ...input.request.source_platforms]).slice(0, input.maxCandidates);
    if (!urls.length) return [];

    const results = await Promise.allSettled(urls.map((url) => this.inspectUrl(url)));
    return results
      .map((result) => (result.status === "fulfilled" ? result.value : null))
      .filter((item): item is CandidateSource => Boolean(item))
      .sort((a, b) => b.trend_score - a.trend_score)
      .slice(0, input.maxCandidates);
  }

  private async inspectUrl(url: string): Promise<CandidateSource> {
    const args = [url, "--dump-single-json", "--skip-download", "--no-warnings"];
    if (process.env.COOKIES_FILE) {
      args.splice(1, 0, "--cookies", process.env.COOKIES_FILE);
    }
    const info = await runJson<YtDlpInfo>(this.binary, args);
    const platform = inferPlatformFromUrl(info.webpage_url || info.original_url || url);
    const views = Number(info.view_count ?? 0);
    const likes = Number(info.like_count ?? 0);
    const comments = Number(info.comment_count ?? 0);
    const sourceId = sanitizeSourceId(`${platform}_${info.id || info.webpage_url || url}`);

    return {
      id: sourceId,
      title: info.title || `${platform} 外部素材`,
      url: info.webpage_url || info.original_url || url,
      platform,
      source: "yt-dlp-url",
      channel_or_author: info.channel || info.uploader || info.uploader_id || "",
      published_at: info.timestamp ? new Date(info.timestamp * 1000).toISOString() : formatUploadDate(info.upload_date),
      views,
      likes,
      comments_count: comments,
      description: info.description || "",
      tags: info.tags || [],
      trend_score: scoreImportedSource(views, likes, comments),
      why_candidate: "用户提供的真实链接已解析，可作为可追溯研究素材。",
      domestic_potential: "可结合原始标题、简介、台词或评论线索，转译成中文观众关心的观点。",
      animation_potential: "适合提炼成结构卡片、流程图、对比块或逐步讲解动画。",
      risk_level: "medium",
      risk_reason: "跨平台链接仅作为研究线索使用；下载媒体、登录态或二次使用需遵守平台规则和用户授权。"
    };
  }
}

function formatUploadDate(uploadDate?: string) {
  if (!uploadDate || uploadDate.length !== 8) return "";
  return `${uploadDate.slice(0, 4)}-${uploadDate.slice(4, 6)}-${uploadDate.slice(6, 8)}T00:00:00.000Z`;
}

function scoreImportedSource(views: number, likes: number, comments: number) {
  const raw = Math.log10(Math.max(views, 1)) * 13 + Math.log10(Math.max(likes, 1)) * 5 + Math.log10(Math.max(comments, 1)) * 4 + 12;
  return Math.max(35, Math.min(95, Math.round(raw)));
}
