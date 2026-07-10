import { spawn } from "node:child_process";
import type { CandidateSource } from "@hot-explainer/shared";
import type { SourceSearchInput, SourceSearchProvider } from "../shared/SourceTypes";
import { extractUrls } from "../shared/UrlUtils";

interface YtDlpSearchItem {
  id?: string;
  title?: string;
  description?: string;
  duration?: number;
  channel?: string;
  uploader?: string;
  upload_date?: string;
  timestamp?: number;
  view_count?: number;
  like_count?: number;
  comment_count?: number;
  webpage_url?: string;
  url?: string;
  tags?: string[];
}

export class YtDlpYouTubeProvider implements SourceSearchProvider {
  readonly id = "youtube-yt-dlp";
  readonly label = "YouTube 免费搜索";

  constructor(private binary = process.env.YT_DLP_BIN || "yt-dlp") {}

  isConfigured() {
    return true;
  }

  async search(input: SourceSearchInput): Promise<CandidateSource[]> {
    if (extractUrls([input.request.topic]).length) return [];
    const query = `ytsearch${Math.min(input.maxCandidates, 20)}:${input.request.topic}`;
    const rows = await runYtDlp(this.binary, [query, "--flat-playlist", "--dump-json", "--skip-download", "--no-warnings"]);

    return rows.map((item, index) => {
      const videoId = item.id || `unknown_${index}`;
      const views = Number(item.view_count ?? 0);
      const likes = Number(item.like_count ?? 0);
      const comments = Number(item.comment_count ?? 0);
      return {
        id: `yt_${videoId}`,
        title: item.title || "Untitled YouTube video",
        url: item.webpage_url || item.url || `https://www.youtube.com/watch?v=${videoId}`,
        platform: "youtube",
        source: "yt-dlp",
        channel_or_author: item.channel || item.uploader || "",
        published_at: item.timestamp ? new Date(item.timestamp * 1000).toISOString() : formatUploadDate(item.upload_date),
        views,
        likes,
        comments_count: comments,
        description: item.description || "",
        tags: item.tags || [],
        trend_score: scoreTrend(views, likes, comments, index),
        why_candidate: "免费搜索命中，可继续抽取字幕、简介、评论线索和相关资料。",
        domestic_potential: "可以转译为中文观众关心的工具价值、使用门槛、效率收益和风险判断。",
        animation_potential: "适合转成流程图、对比表、产品界面 mock、数据卡片或结论卡。",
        risk_level: "low",
        risk_reason: "仅作为研究来源，不下载和复用原视频画面。"
      } satisfies CandidateSource;
    });
  }
}

function runYtDlp(binary: string, args: string[]): Promise<YtDlpSearchItem[]> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += String(chunk)));
    child.stderr.on("data", (chunk) => (stderr += String(chunk)));
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(stderr.trim() || `${binary} exited with ${code}`));
        return;
      }
      const items = stdout
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => JSON.parse(line) as YtDlpSearchItem);
      resolve(items);
    });
  });
}

function formatUploadDate(uploadDate?: string) {
  if (!uploadDate || uploadDate.length !== 8) return "";
  return `${uploadDate.slice(0, 4)}-${uploadDate.slice(4, 6)}-${uploadDate.slice(6, 8)}T00:00:00.000Z`;
}

function scoreTrend(views: number, likes: number, comments: number, rank: number) {
  const raw = Math.log10(Math.max(views, 1)) * 14 + Math.log10(Math.max(likes, 1)) * 6 + Math.log10(Math.max(comments, 1)) * 4 - rank * 2;
  return Math.max(1, Math.min(99, Math.round(raw)));
}
