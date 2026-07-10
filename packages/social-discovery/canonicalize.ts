import { inferSocialPlatform } from "./registry";

const TRACKING_PARAMETERS = new Set([
  "fbclid",
  "gclid",
  "igshid",
  "mc_cid",
  "mc_eid",
  "ref",
  "ref_src",
  "si",
  "spm_id_from",
  "source",
  "feature"
]);

export function canonicalizeSocialUrl(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password || !url.hostname) return null;

  url.protocol = "https:";
  url.hash = "";
  stripTrackingParameters(url);

  const platform = inferSocialPlatform(url.toString());
  if (platform === "youtube") return canonicalizeYouTube(url);
  if (platform === "instagram") return canonicalizeInstagram(url);
  if (platform === "tiktok") return canonicalizeIdPath(url, "tiktok.com", /\/video\/(\d+)/i, "/video/");
  if (platform === "douyin") return canonicalizeIdPath(url, "douyin.com", /\/video\/(\d+)/i, "/video/");
  if (platform === "x") return canonicalizeX(url);
  if (platform === "bilibili") return canonicalizeBilibili(url);
  if (platform === "github") {
    url.hostname = "github.com";
    url.pathname = normalizePath(url.pathname.toLowerCase());
  } else if (platform === "product-hunt") {
    url.hostname = "www.producthunt.com";
    url.pathname = normalizePath(url.pathname);
  } else if (platform === "hacker-news") {
    url.hostname = "news.ycombinator.com";
    const itemId = url.searchParams.get("id");
    url.search = itemId && url.pathname === "/item" ? `?id=${encodeURIComponent(itemId)}` : sortedSearch(url.searchParams);
  } else {
    url.hostname = url.hostname.toLowerCase();
    url.pathname = normalizePath(url.pathname);
    url.search = sortedSearch(url.searchParams);
  }
  return url.toString().replace(/\/$/, "");
}

function canonicalizeYouTube(url: URL): string {
  const host = url.hostname.toLowerCase();
  let id = host.endsWith("youtu.be") ? url.pathname.split("/").filter(Boolean)[0] : url.searchParams.get("v") ?? undefined;
  const pathMatch = url.pathname.match(/^\/(?:shorts|embed|live)\/([^/?#]+)/i);
  if (!id && pathMatch) id = pathMatch[1];
  if (id) return `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
  url.hostname = "www.youtube.com";
  url.pathname = normalizePath(url.pathname);
  url.search = sortedSearch(url.searchParams);
  return url.toString().replace(/\/$/, "");
}

function canonicalizeInstagram(url: URL): string {
  const match = url.pathname.match(/^\/(p|reel|tv)\/([^/?#]+)/i);
  if (match) return `https://www.instagram.com/${match[1]!.toLowerCase()}/${match[2]}`;
  url.hostname = "www.instagram.com";
  url.pathname = normalizePath(url.pathname);
  url.search = sortedSearch(url.searchParams);
  return url.toString().replace(/\/$/, "");
}

function canonicalizeX(url: URL): string {
  const match = url.pathname.match(/^\/[^/]+\/status\/(\d+)/i);
  if (match) return `https://x.com/i/status/${match[1]}`;
  url.hostname = "x.com";
  url.pathname = normalizePath(url.pathname);
  url.search = sortedSearch(url.searchParams);
  return url.toString().replace(/\/$/, "");
}

function canonicalizeBilibili(url: URL): string {
  const match = url.pathname.match(/\/video\/(BV[\da-z]+|av\d+)/i);
  if (match) return `https://www.bilibili.com/video/${match[1]}`;
  url.hostname = url.hostname.toLowerCase() === "b23.tv" ? "b23.tv" : "www.bilibili.com";
  url.pathname = normalizePath(url.pathname);
  url.search = sortedSearch(url.searchParams);
  return url.toString().replace(/\/$/, "");
}

function canonicalizeIdPath(url: URL, hostname: string, pattern: RegExp, prefix: string): string {
  const match = url.pathname.match(pattern);
  if (match) return `https://www.${hostname}${prefix}${match[1]}`;
  url.hostname = `www.${hostname}`;
  url.pathname = normalizePath(url.pathname);
  url.search = sortedSearch(url.searchParams);
  return url.toString().replace(/\/$/, "");
}

function stripTrackingParameters(url: URL): void {
  for (const key of [...url.searchParams.keys()]) {
    if (key.toLowerCase().startsWith("utm_") || TRACKING_PARAMETERS.has(key.toLowerCase())) url.searchParams.delete(key);
  }
}

function sortedSearch(parameters: URLSearchParams): string {
  const entries = [...parameters.entries()].sort(([aKey, aValue], [bKey, bValue]) => aKey.localeCompare(bKey) || aValue.localeCompare(bValue));
  const sorted = new URLSearchParams(entries).toString();
  return sorted ? `?${sorted}` : "";
}

function normalizePath(pathname: string): string {
  const collapsed = pathname.replace(/\/{2,}/g, "/");
  return collapsed.length > 1 ? collapsed.replace(/\/+$/, "") : collapsed;
}
