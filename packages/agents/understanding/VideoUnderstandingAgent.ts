import type { ProjectRequest } from "@hot-explainer/shared";
import { getLLMConfigStatus, JsonRepairer, LLMCallLogger, LLMRouter } from "@hot-explainer/llm";

export interface ResearchSourceForUnderstanding {
  id?: string;
  title?: string;
  url?: string;
  author?: string;
  summary?: string;
  key_points?: string[];
  evidence?: string[];
  relevance?: number;
}

export interface TranscriptForUnderstanding {
  source_id?: string;
  platform?: string;
  language?: string;
  segments?: Array<{ start?: number; end?: number; text?: string }>;
  summary?: string;
  important_quotes?: string[];
  provider?: string;
  unavailable_reason?: string;
}

export interface VideoUnderstanding {
  mode: "llm" | "offline";
  topic: string;
  source_count: number;
  transcript_source_count: number;
  video_summary: string;
  core_claims: string[];
  reusable_evidence: string[];
  key_quotes: string[];
  audience_questions: string[];
  chinese_angle: string;
  animation_opportunities: string[];
  copyright_notes: string[];
  next_steps: string[];
}

export async function understandVideos(
  request: ProjectRequest,
  sources: ResearchSourceForUnderstanding[],
  transcripts: TranscriptForUnderstanding[],
  logger?: LLMCallLogger
): Promise<VideoUnderstanding> {
  const fallback = buildOfflineUnderstanding(request, sources, transcripts);
  const config = getLLMConfigStatus();
  if (!config.configured) return fallback;

  const prompt = buildPrompt(request, sources, transcripts);
  const router = new LLMRouter();
  try {
    const response = await router.generate(
      [
        {
          role: "system",
          content:
            "你是视频研究与二创策划智能体。你只输出严格 JSON，不输出 Markdown。你必须区分可复用观点和不可搬运原视频画面。公开成片文案必须是中文，不要把外文原始标题直接写进总结。"
        },
        { role: "user", content: prompt }
      ],
      { agentName: "VideoUnderstandingAgent", responseFormat: "json", temperature: 0.25 },
      logger
    );

    const parsed = new JsonRepairer().parse<Partial<VideoUnderstanding>>(response.content, fallback);
    return normalizeUnderstanding({ ...fallback, ...parsed, mode: "llm" }, request, sources, transcripts);
  } catch {
    return fallback;
  }
}

function buildPrompt(request: ProjectRequest, sources: ResearchSourceForUnderstanding[], transcripts: TranscriptForUnderstanding[]) {
  return JSON.stringify(
    {
      task: "理解这些外网视频/素材，输出给中文原创全动画视频流水线使用的结构化研究结果。",
      output_schema: {
        video_summary: "2-4 句总结这些素材到底讲了什么",
        core_claims: ["核心判断 1", "核心判断 2"],
        reusable_evidence: ["可复述证据，不要搬运画面"],
        key_quotes: ["最关键台词，短句"],
        audience_questions: ["中文观众会问的问题"],
        chinese_angle: "中文化讲解角度",
        animation_opportunities: ["适合做成什么动画"],
        copyright_notes: ["哪些不能直接搬运"],
        next_steps: ["后续缺什么信息"]
      },
      request,
      sources: sources.slice(0, 5),
      transcripts: transcripts.slice(0, 5).map((transcript) => ({
        source_id: transcript.source_id,
        platform: transcript.platform,
        language: transcript.language,
        summary: transcript.summary,
        important_quotes: transcript.important_quotes?.slice(0, 8),
        transcript_preview: transcript.segments?.slice(0, 80).map((segment) => segment.text).join(" ")
      }))
    },
    null,
    2
  );
}

function buildOfflineUnderstanding(
  request: ProjectRequest,
  sources: ResearchSourceForUnderstanding[],
  transcripts: TranscriptForUnderstanding[]
): VideoUnderstanding {
  const transcriptSources = transcripts.filter((item) => item.segments?.length);
  const quotes = transcripts.flatMap((item) => item.important_quotes ?? []).filter(Boolean).slice(0, 8);
  const transcriptTextCount = transcriptSources.reduce((total, item) => total + (item.segments?.length ?? 0), 0);
  return normalizeUnderstanding(
    {
      mode: "offline",
      topic: request.topic,
      source_count: sources.length,
      transcript_source_count: transcriptSources.length,
      video_summary: sources.length
        ? `已围绕「${displayTopic(request.topic)}」读取 ${sources.length} 个可追溯来源，其中 ${transcriptSources.length} 个来源拿到台词，共 ${transcriptTextCount} 条片段，可进入原创解读。`
        : `已围绕「${displayTopic(request.topic)}」建立素材理解，但来源信息仍需补充。`,
      core_claims: [
        "先判断素材是否真的改变用户工作流，而不是只看热度。",
        "可复用的是观点、结构和公开事实，不是原视频画面。"
      ],
      reusable_evidence: sources.flatMap((source) => source.evidence ?? []).filter(Boolean).slice(0, 6),
      key_quotes: quotes,
      audience_questions: ["这件事对我有什么用？", "它是真的趋势还是营销？", "国内用户怎么判断是否值得跟进？"],
      chinese_angle: "把外网内容翻译成中文用户能执行的判断标准和使用场景。",
      animation_opportunities: ["分层卡片解释概念", "流程线展示工作流变化", "对比块拆解新旧方案", "底部大字幕同步讲解"],
      copyright_notes: ["不复刻原视频画面", "不照搬原作者脚本", "只使用链接、标题、公开元数据和短句证据做研究"],
      next_steps: transcriptSources.length ? ["进入原创观点和中文口播脚本生成"] : ["补充字幕、cookies 或 ASR 转写后再生成深度脚本"]
    },
    request,
    sources,
    transcripts
  );
}

function displayTopic(topic: string) {
  const lower = topic.toLowerCase();
  if (lower.includes("video")) return "智能视频工具";
  if (lower.includes("agent")) return "智能体工具";
  if (lower === "ai 工具" || lower === "ai tools") return "智能工具";
  return topic.replace(/AI video tools/gi, "智能视频工具").replace(/AI tools/gi, "智能工具").replace(/\bAI\b/g, "智能").replace(/\bai\b/g, "智能");
}

function normalizeUnderstanding(
  value: Partial<VideoUnderstanding>,
  request: ProjectRequest,
  sources: ResearchSourceForUnderstanding[],
  transcripts: TranscriptForUnderstanding[]
): VideoUnderstanding {
  return {
    mode: value.mode ?? "offline",
    topic: value.topic || request.topic,
    source_count: sources.length,
    transcript_source_count: transcripts.filter((item) => item.segments?.length).length,
    video_summary: cleanPublicText(value.video_summary || `已读取「${displayTopic(request.topic)}」相关素材。`, 120),
    core_claims: ensureList(value.core_claims, ["素材需要先理解，再改写成原创观点。"]).map((item) => cleanPublicText(item, 72)).slice(0, 5),
    reusable_evidence: ensureList(value.reusable_evidence, []).map((item) => cleanPublicText(item, 56)).slice(0, 8),
    key_quotes: ensureList(value.key_quotes, []).map((item) => cleanPublicText(item, 80)).slice(0, 8),
    audience_questions: ensureList(value.audience_questions, ["中文观众为什么要看这个？"]).map((item) => cleanPublicText(item, 42)).slice(0, 6),
    chinese_angle: cleanPublicText(value.chinese_angle || "转成中文用户可理解、可执行的判断框架。", 90),
    animation_opportunities: ensureList(value.animation_opportunities, ["中心卡片", "流程图", "对比块"]).map((item) => cleanPublicText(item, 42)).slice(0, 8),
    copyright_notes: ensureList(value.copyright_notes, ["不搬运原视频画面"]).map((item) => cleanPublicText(item, 42)).slice(0, 6),
    next_steps: ensureList(value.next_steps, ["进入下一步观点生成"]).map((item) => cleanPublicText(item, 42)).slice(0, 6)
  };
}

function ensureList(value: unknown, fallback: string[]) {
  return Array.isArray(value) ? value.map(String).filter(Boolean) : fallback;
}

function cleanPublicText(value: string, maxLength: number) {
  const cleaned = value
    .replace(/https?:\/\/\S+/g, "来源链接")
    .replace(/AI video tools/gi, "智能视频工具")
    .replace(/AI tools/gi, "智能工具")
    .replace(/AI Agent/gi, "智能体")
    .replace(/\bAI\b/g, "智能")
    .replace(/\bai\b/g, "智能")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength)}…` : cleaned;
}
