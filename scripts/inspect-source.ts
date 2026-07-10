import { SourceRegistry } from "@hot-explainer/sources";

const input = process.argv.slice(2).join(" ").trim();

if (!input) {
  console.error("Usage: npm run inspect-source -- <topic-or-url>");
  process.exit(1);
}

const registry = new SourceRegistry();
const request = {
  topic: input,
  target_platform: "B站" as const,
  duration: "5分钟" as const,
  language: "中文" as const,
  style: "技术解释" as const,
  persona: "懂技术的朋友" as const,
  time_range: "最近30天" as const,
  source_platforms: ["YouTube", "TikTok", "Instagram", "X", "B站", "抖音", "GitHub", "Web"],
  output_format: "landscape_16_9" as const,
  full_animation: true as const
};

const candidates = await registry.search(request, 8);

console.log(JSON.stringify({ capabilities: registry.capabilities(), candidates }, null, 2));
