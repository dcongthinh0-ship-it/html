import type { CandidateSource } from "@hot-explainer/shared";
import type { SourceSearchInput, SourceSearchProvider } from "../shared/SourceTypes";
import { commandExists, runJson } from "../shared/CommandUtils";
import { extractUrls, inferPlatformFromUrl, sanitizeSourceId } from "../shared/UrlUtils";

type GalleryDlTuple = [number, Record<string, unknown>];

export class GalleryDlProvider implements SourceSearchProvider {
  readonly id = "gallery-dl-url";
  readonly label = "图片/社媒链接解析";

  constructor(private binary = process.env.GALLERY_DL_BIN || "gallery-dl") {}

  isConfigured() {
    return Boolean(process.env.ENABLE_GALLERY_DL === "1" || process.env.GALLERY_DL_BIN);
  }

  async search(input: SourceSearchInput): Promise<CandidateSource[]> {
    if (!(await commandExists(this.binary))) return [];
    const urls = extractUrls([input.request.topic, ...input.request.source_platforms]).slice(0, input.maxCandidates);
    if (!urls.length) return [];

    const results = await Promise.allSettled(urls.map((url) => this.inspectUrl(url)));
    return results
      .map((result) => (result.status === "fulfilled" ? result.value : null))
      .filter((item): item is CandidateSource => Boolean(item))
      .slice(0, input.maxCandidates);
  }

  private async inspectUrl(url: string): Promise<CandidateSource> {
    const rows = await runJson<GalleryDlTuple[]>(this.binary, ["--dump-json", "--range", "1", url]);
    const metadata = rows.find((row) => row[0] === 2)?.[1] ?? rows[0]?.[1] ?? {};
    const platform = inferPlatformFromUrl(url);
    const title = stringValue(metadata.title) || stringValue(metadata.description) || stringValue(metadata.caption) || `${platform} 社媒素材`;
    const author = stringValue(metadata.author) || stringValue(metadata.username) || stringValue(metadata.owner) || "";
    const views = numberValue(metadata.views);
    const likes = numberValue(metadata.likes);
    const comments = numberValue(metadata.comments);

    return {
      id: sanitizeSourceId(`${platform}_${stringValue(metadata.id) || url}`),
      title,
      url,
      platform,
      source: "gallery-dl",
      channel_or_author: author,
      published_at: "",
      views,
      likes,
      comments_count: comments,
      description: stringValue(metadata.description) || stringValue(metadata.caption),
      tags: [],
      trend_score: Math.max(30, Math.min(90, Math.round(Math.log10(Math.max(views, 1)) * 12 + 30))),
      why_candidate: "gallery-dl 已解析该社媒链接元数据，可作为可追溯素材。",
      domestic_potential: "适合提炼成中文讲解中的案例、现象或视觉参考。",
      animation_potential: "适合转成截图标注、卡片拆解、时间线或对比讲解。",
      risk_level: "medium",
      risk_reason: "社媒素材通常需要登录态或 cookies；默认仅保存链接和公开元数据。"
    };
  }
}

function stringValue(value: unknown) {
  return typeof value === "string" ? value : "";
}

function numberValue(value: unknown) {
  return typeof value === "number" ? value : 0;
}
