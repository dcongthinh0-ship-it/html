export function extractUrls(values: string[]) {
  const seen = new Set<string>();
  const urls: string[] = [];
  for (const value of values) {
    const matches = value.match(/https?:\/\/[^\s"'<>，。；、]+/g) ?? [];
    for (const raw of matches) {
      const url = raw.replace(/[)\].,;!?]+$/g, "");
      if (!seen.has(url)) {
        seen.add(url);
        urls.push(url);
      }
    }
  }
  return urls;
}

export function inferPlatformFromUrl(url: string) {
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return "web";
  }
  if (host.includes("youtube") || host.includes("youtu.be")) return "youtube";
  if (host.includes("tiktok")) return "tiktok";
  if (host.includes("douyin")) return "douyin";
  if (host.includes("instagram")) return "instagram";
  if (host.includes("twitter") || host.includes("x.com")) return "x";
  if (host.includes("bilibili") || host.includes("b23.tv")) return "bilibili";
  if (host.includes("reddit")) return "reddit";
  if (host.includes("vimeo")) return "vimeo";
  return host.replace(/^www\./, "") || "web";
}

export function sanitizeSourceId(value: string) {
  return value.replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 80);
}
