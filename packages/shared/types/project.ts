import type { StepName, WorkflowState } from "./workflow";

export type TargetPlatform = "B站" | "西瓜视频" | "YouTube 横版" | "课程平台";
export type ExplainStyle = "犀利拆解" | "小白科普" | "商业分析" | "技术解释" | "冷知识讲解";
export type Persona = "懂技术的朋友" | "产品经理" | "程序员" | "科普博主" | "商业观察者";
export type TimeRange = "最近7天" | "最近30天" | "最近90天";

export interface ProjectRequest {
  topic: string;
  /** A creator-provided source link. It is retained so the research trail is reproducible. */
  source_url?: string;
  /** Creator-provided files registered in the canonical asset library. */
  source_asset_ids?: string[];
  target_platform: TargetPlatform;
  duration: "3分钟" | "5分钟" | "8分钟" | "10分钟";
  language: "中文";
  style: ExplainStyle;
  persona: Persona;
  time_range: TimeRange;
  source_platforms: string[];
  output_format: "landscape_16_9";
  full_animation: true;
  voice?: {
    provider: "macos-say" | "edge-tts";
    voice: string;
    speed: string;
  };
  subtitle_style?: {
    max_chars: number;
    font_size: number;
    color: string;
    background: string;
  };
}

export interface ProjectManifest {
  project_id: string;
  name: string;
  created_at: string;
  updated_at: string;
  current_step: StepName;
  summary: string;
}

export interface CandidateSource {
  id: string;
  title: string;
  url: string;
  platform: string;
  source: string;
  channel_or_author: string;
  published_at: string;
  views: number;
  likes: number;
  comments_count: number;
  description: string;
  tags: string[];
  trend_score: number;
  why_candidate: string;
  domestic_potential: string;
  animation_potential: string;
  risk_level: "low" | "medium" | "high";
  risk_reason: string;
}

export interface ProjectSummary {
  manifest: ProjectManifest;
  request: ProjectRequest;
  state: WorkflowState;
}

export interface ProjectDetail extends ProjectSummary {
  files: Record<string, unknown>;
  textFiles: Record<string, string>;
}
