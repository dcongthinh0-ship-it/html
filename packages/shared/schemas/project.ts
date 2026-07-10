import { z } from "zod";

export const projectRequestSchema = z.object({
  topic: z.string().min(1),
  source_url: z.string().url().optional(),
  source_asset_ids: z.array(z.string().min(1)).default([]),
  target_platform: z.enum(["B站", "西瓜视频", "YouTube 横版", "课程平台"]).default("B站"),
  duration: z.enum(["3分钟", "5分钟", "8分钟", "10分钟"]).default("5分钟"),
  language: z.literal("中文").default("中文"),
  style: z.enum(["犀利拆解", "小白科普", "商业分析", "技术解释", "冷知识讲解"]).default("技术解释"),
  persona: z.enum(["懂技术的朋友", "产品经理", "程序员", "科普博主", "商业观察者"]).default("懂技术的朋友"),
  time_range: z.enum(["最近7天", "最近30天", "最近90天"]).default("最近30天"),
  source_platforms: z.array(z.string()).default(["YouTube", "GitHub", "Product Hunt", "Hacker News", "Web"]),
  output_format: z.literal("landscape_16_9").default("landscape_16_9"),
  full_animation: z.literal(true).default(true),
  voice: z
    .object({
      provider: z.enum(["macos-say", "edge-tts"]).default("macos-say"),
      voice: z.string().default("Tingting"),
      speed: z.string().default("1.0")
    })
    .default({ provider: "macos-say", voice: "Tingting", speed: "1.0" }),
  subtitle_style: z
    .object({
      max_chars: z.number().int().min(12).max(32).default(22),
      font_size: z.number().int().min(28).max(72).default(44),
      color: z.string().default("#111827"),
      background: z.string().default("rgba(255,250,241,.72)")
    })
    .default({ max_chars: 22, font_size: 44, color: "#111827", background: "rgba(255,250,241,.72)" })
});

export const createProjectSchema = projectRequestSchema.extend({
  name: z.string().optional()
});
