import type { ProviderCapabilityDescriptor, SocialPlatform } from "./types";

export const SOCIAL_PROVIDER_CAPABILITIES = [
  descriptor("youtube", "YouTube", ["youtube", "youtube 横版", "油管"], ["youtube.com", "youtu.be"], true, true, 0.82, 0.35),
  descriptor("tiktok", "TikTok", ["tiktok", "tik tok"], ["tiktok.com"], true, true, 0.7, 0.48),
  descriptor("instagram", "Instagram", ["instagram", "ins"], ["instagram.com"], true, true, 0.72, 0.45),
  descriptor("x", "X", ["x", "twitter", "推特"], ["x.com", "twitter.com"], false, true, 0.68, 0.3),
  descriptor("bilibili", "Bilibili", ["bilibili", "b站", "哔哩哔哩"], ["bilibili.com", "b23.tv"], true, true, 0.76, 0.38),
  descriptor("douyin", "Douyin", ["douyin", "抖音"], ["douyin.com"], true, true, 0.7, 0.5),
  descriptor("github", "GitHub", ["github", "开源"], ["github.com"], false, true, 0.9, 0.15),
  descriptor("product-hunt", "Product Hunt", ["product hunt", "product-hunt", "producthunt"], ["producthunt.com"], false, true, 0.8, 0.2),
  descriptor("hacker-news", "Hacker News", ["hacker news", "hacker-news", "hn"], ["news.ycombinator.com"], false, true, 0.8, 0.2),
  descriptor("web", "Web", ["web", "网页", "全网"], [], false, false, 0.62, 0.25)
] as const satisfies readonly ProviderCapabilityDescriptor[];

export function capabilityFor(platform: SocialPlatform): ProviderCapabilityDescriptor {
  return SOCIAL_PROVIDER_CAPABILITIES.find((item) => item.platform === platform)!;
}

function descriptor(
  platform: SocialPlatform,
  label: string,
  aliases: readonly string[],
  hostnames: readonly string[],
  transcript: boolean,
  comments: boolean,
  credibilityBaseline: number,
  defaultCopyrightRisk: number
): ProviderCapabilityDescriptor {
  return {
    platform,
    label,
    aliases,
    hostnames,
    capabilities: {
      search: true,
      directLinkInspection: true,
      metadataEnrichment: true,
      transcript,
      comments
    },
    credibilityBaseline,
    defaultCopyrightRisk
  };
}
