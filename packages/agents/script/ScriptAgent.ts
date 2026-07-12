import {
  narrativeTimelineSchema,
  type NarrationBeat,
  type NarrativeEvidence,
  type NarrativeTimeline,
  type NarrativeVisualIntent,
  type ProjectRequest
} from "@hot-explainer/shared";
import {
  getLLMConfigStatus,
  JsonRepairer,
  LLMCallLogger,
  LLMRouter,
  type LLMCallOptions,
  type LLMMessage,
  type LLMResponse
} from "@hot-explainer/llm";

/** The evidence-bearing subset of research that the script writer is allowed to use. */
export interface ScriptEvidenceSource {
  id: string;
  title?: string;
  url?: string;
  summary?: string;
  evidence?: string[];
  key_points?: string[];
  important_quotes?: string[];
}

export interface ScriptInsightInput {
  main_argument?: string;
  what_happened?: string;
  audience_pain_point?: string;
  domestic_angle?: string;
  useful_information?: string[];
  animation_potential?: string;
  counter_arguments?: string[];
  examples?: string[];
  recommended_structure?: string[];
}

export interface ScriptWritingInput {
  request: ProjectRequest;
  insight: ScriptInsightInput;
  sources: ScriptEvidenceSource[];
}

/** A small interface keeps the writer independently testable without a real network call. */
export interface ScriptLLMClient {
  generate(messages: LLMMessage[], options: LLMCallOptions, logger?: LLMCallLogger): Promise<LLMResponse>;
}

export interface ScriptWriterDependencies {
  router?: ScriptLLMClient;
  logger?: LLMCallLogger;
  /** Tests and controlled offline environments can make the model availability explicit. */
  isLLMConfigured?: boolean;
}

export interface LegacyScriptProjection {
  markdown: string;
  json: {
    title: string;
    subtitle: string;
    hook: string;
    chapters: Array<{ chapter_id: string; title: string; duration: number; voiceover: string; key_points: string[] }>;
    full_script: string;
    cta: string;
    estimated_duration_seconds: number;
  };
  hooks: { hooks: Array<{ text: string; style: "contrast" | "question" | "benefit"; score: number }> };
  publishCopy: string;
}

export interface ScriptWriteResult {
  timeline: NarrativeTimeline;
  /** Compatibility projection while downstream stages migrate to NarrativeTimeline. */
  legacy: LegacyScriptProjection;
  markdown: string;
  hooks: LegacyScriptProjection["hooks"];
  publishCopy: string;
}

export function generateScript(
  request: ProjectRequest,
  insight: {
    main_argument?: string;
    what_happened?: string;
    audience_pain_point?: string;
    domestic_angle?: string;
    useful_information?: string[];
    animation_potential?: string;
  }
) {
  const topic = displayTopic(request.topic);
  const mainArgument = localizeText(insight.main_argument || `判断 ${topic} 是否值得关注，要看它是否改变真实工作流。`, topic);
  const audienceQuestion = localizeText(insight.audience_pain_point || "中文观众真正关心的是：这件事到底对我有什么用。", topic);
  const domesticAngle = localizeText(insight.domestic_angle || "把海外热度转成国内用户可执行的判断标准。", topic);
  const useful = normalizeKeyPoints(insight.useful_information);
  const title = `${topic} 真正值得关注的，不是热度`;
  const chapters = [
    {
      chapter_id: "ch_01",
      title: "先把热闹降噪",
      duration: 45,
      voiceover: `最近海外关于 ${topic} 的内容很多，但这条视频不追热闹。我们先问一个更硬的问题：${mainArgument}`,
      key_points: ["热度不等于价值", "先提出判断标准", "是否改变工作流"]
    },
    {
      chapter_id: "ch_02",
      title: "素材里真正有用的部分",
      duration: 90,
      voiceover: `我会把原视频里的信息拆成三类：${useful.join("、")}。这些可以复述、可以解释、可以动画化，但原视频画面和原作者表达不能直接搬。`,
      key_points: useful
    },
    {
      chapter_id: "ch_03",
      title: "国内用户怎么判断",
      duration: 105,
      voiceover: `${audienceQuestion} 所以中文化的讲法不是照着翻译，而是换成一个判断框架：${domesticAngle}`,
      key_points: ["用户问题", "中文化角度", "判断框架"]
    },
    {
      chapter_id: "ch_04",
      title: "结论",
      duration: 60,
      voiceover: `结论就是：${mainArgument} 后面的动画会用卡片、流程和对比，把这个判断一步一步讲清楚。`,
      key_points: ["原创观点", "明确判断", "动画表达"]
    }
  ];
  const fullScript = chapters.map((chapter) => chapter.voiceover).join("\n\n");
  return {
    markdown: `# ${title}\n\n${chapters.map((chapter) => `## ${chapter.title}\n${chapter.voiceover}`).join("\n\n")}\n\n## CTA\n如果你想，我下一条可以把这个判断框架做成一张清单。`,
    json: {
      title,
      subtitle: "海外热度背后的中文化判断框架",
      hook: `别急着追 ${topic}，先看它有没有改变真实工作流。`,
      chapters,
      full_script: fullScript,
      cta: "关注我，继续拆真正有用的海外趋势。",
      estimated_duration_seconds: request.duration === "3分钟" ? 180 : request.duration === "8分钟" ? 480 : request.duration === "10分钟" ? 600 : 300
    },
    hooks: {
      hooks: [
        { text: `别急着追 ${topic}，先看它有没有改变真实工作流。`, style: "contrast", score: 91 },
        { text: `${topic} 火了，但真正的问题不是它有多新。`, style: "question", score: 84 },
        { text: `如果一个趋势不能让你少走一步，它可能只是噪音。`, style: "benefit", score: 88 }
      ]
    },
    publishCopy: `标题：${title}\n\n简介：用中文观众能理解的判断框架，拆解 ${topic} 为什么在海外变热，以及它到底值不值得跟进。\n\n标签：#科技解读 #智能工具 #海外趋势 #全动画讲解`
  };
}

function displayTopic(topic: string) {
  const lower = topic.toLowerCase();
  if (lower.includes("video")) return "智能视频工具";
  if (lower.includes("agent")) return "智能体工具";
  if (lower === "ai 工具" || lower === "ai tools") return "智能工具";
  return topic
    .replace(/AI video tools/gi, "智能视频工具")
    .replace(/AI tools/gi, "智能工具")
    .replace(/\bAI\b/g, "智能")
    .replace(/\bai\b/g, "智能");
}

function localizeText(text: string, topic: string) {
  return text
    .replace(/AI video tools/gi, topic)
    .replace(/AI tools/gi, "智能工具")
    .replace(/\bAI\b/g, "智能")
    .replace(/\bai\b/g, "智能");
}

function normalizeKeyPoints(points?: string[]) {
  const fallback = ["原视频观点", "关键台词", "热度信号"];
  if (!points?.length) return fallback;
  const skip = ["免费搜索命中", "继续抽取字幕", "待补充", "暂无", "http", "www."];
  const unique = new Set<string>();
  for (const point of points) {
    const text = point.trim();
    if (!text || skip.some((word) => text.includes(word))) continue;
    if (/^[\x00-\x7F\s.,:;!?'"()&/-]+$/.test(text) || text.length > 28) continue;
    unique.add(localizeText(text, "智能工具").slice(0, 14));
  }
  const normalized = [...unique].slice(0, 3);
  return [...normalized, ...fallback].slice(0, 3);
}

const VISUAL_LAYOUTS = ["title", "quote", "comparison", "timeline", "flow", "data", "checklist", "conclusion"] as const;
const VISUAL_MOTIONS = ["reveal", "compare", "sequence", "highlight", "none"] as const;

/**
 * Writes the source-linked narrative that voice, subtitles and visuals share.
 * This is intentionally async: configured projects use Bailian through LLMRouter;
 * unavailable or invalid model output becomes a clearly blocked preview, never a
 * falsely publishable template.
 */
export async function writeScript(input: ScriptWritingInput, dependencies: ScriptWriterDependencies = {}): Promise<ScriptWriteResult> {
  const sources = normalizeSources(input.sources);
  const configured = dependencies.isLLMConfigured ?? getLLMConfigStatus().configured;
  if (!configured) {
    return toWriteResult(buildBlockedPreview(input, sources, "未配置可用的大模型；离线草稿只能预览，不能进入正式配音或渲染。"));
  }

  const router = dependencies.router ?? new LLMRouter();
  try {
    const response = await router.generate(
      [
        {
          role: "system",
          content:
            "你是中文原创视频编剧智能体。你只输出严格 JSON，不输出 Markdown。每个口播节拍必须由给定来源支持，不能编造来源、数据、案例或引用；不得复述原视频脚本，也不得写任何制作过程说明。"
        },
        { role: "user", content: buildWritingPrompt(input, sources) }
      ],
      {
        agentName: "NarrativeScriptWriter",
        responseFormat: "json",
        temperature: 0.35,
        timeoutMs: 240_000,
        enableThinking: false
      },
      dependencies.logger
    );
    const draft = new JsonRepairer().parse<unknown>(response.content, {});
    const initialTimeline = normalizeGeneratedTimeline(draft, input, sources);
    const timeline = await extendTimelineIfNeeded(initialTimeline, input, sources, router, dependencies.logger);
    return toWriteResult(timeline);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return toWriteResult(buildBlockedPreview(input, sources, `智能编剧调用失败：${cleanText(detail, 140)}。离线草稿不能进入正式配音或渲染。`));
  }
}

/**
 * Models occasionally stop a long script early even when the individual beats are
 * good.  Treat that as an incomplete draft, not as material that can silently
 * enter voice/render.  One focused continuation request is both cheaper and more
 * reliable than asking the model to regenerate a five-minute script from scratch.
 */
async function extendTimelineIfNeeded(
  timeline: NarrativeTimeline,
  input: ScriptWritingInput,
  sources: ScriptEvidenceSource[],
  router: ScriptLLMClient,
  logger?: LLMCallLogger
): Promise<NarrativeTimeline> {
  if (!needsDurationExtension(timeline)) return timeline;

  const secondsMissing = Math.max(0, timeline.targetDurationSeconds - timeline.estimatedDurationSeconds);
  // Five seconds is deliberately conservative: the normalizer enforces 3–8s,
  // and this keeps the completed timeline inside the target-duration tolerance.
  const additionalBeatCount = Math.min(48, Math.max(1, Math.ceil(secondsMissing / 5)));
  try {
    const response = await router.generate(
      [
        {
          role: "system",
          content:
            "你是中文原创视频编剧智能体。你只输出严格 JSON。你正在续写已有脚本，只能补充新的、可追溯来源支持的内容节拍，不能重写、重复或评论已有内容。"
        },
        { role: "user", content: buildContinuationPrompt(input, sources, timeline, additionalBeatCount) }
      ],
      {
        agentName: "NarrativeScriptWriterContinuation",
        responseFormat: "json",
        temperature: 0.3,
        timeoutMs: 180_000,
        enableThinking: false
      },
      logger
    );
    const addition = asRecord(new JsonRepairer().parse<unknown>(response.content, {}));
    const additionalBeats = Array.isArray(addition.beats) ? addition.beats : [];
    if (!additionalBeats.length) return timeline;
    return normalizeGeneratedTimeline(
      {
        title: timeline.title,
        hook: timeline.hook,
        beats: [...timeline.beats, ...additionalBeats]
      },
      input,
      sources
    );
  } catch {
    // The initial timeline remains blocked and its reasons remain visible to the
    // workflow; a continuation failure must never convert it into a fake success.
    return timeline;
  }
}

function needsDurationExtension(timeline: NarrativeTimeline) {
  if (timeline.mode !== "llm" || timeline.publication.status !== "blocked") return false;
  return timeline.publication.reasons.length > 0 && timeline.publication.reasons.every(isDurationOnlyReason);
}

function isDurationOnlyReason(reason: string) {
  return reason.startsWith("节拍数量不足：") || reason.startsWith("预估口播 ");
}

function buildContinuationPrompt(
  input: ScriptWritingInput,
  sources: ScriptEvidenceSource[],
  timeline: NarrativeTimeline,
  additionalBeatCount: number
) {
  return JSON.stringify(
    {
      task: "续写已有中文原创全动画讲解脚本，使其达到目标时长。",
      target_duration_seconds: timeline.targetDurationSeconds,
      existing_estimated_duration_seconds: timeline.estimatedDurationSeconds,
      additional_beat_count: additionalBeatCount,
      rules: [
        `必须恰好输出 ${additionalBeatCount} 个新的 beat；每个 beat 5–8 秒。`,
        "只补充尚未讲过的角度：证据细节、用户决策步骤、边界条件、反例或结论推进；不得复述已有句子。",
        "每个 beat 必须引用 supplied_sources 中的 sourceIds，并提供对应 evidence；不得编造数据、案例、引用或来源。",
        "每个 beat 必须有新增画面信息：onScreenText 和 visualIntent。禁止空卡片、重复闪烁和制作过程说明。",
        "只返回 {\"beats\":[...]}，不要返回标题、解释或 Markdown。"
      ],
      output_beat_schema: {
        narration: "一条完整的中文口播",
        sourceIds: ["source-id"],
        evidence: [{ sourceId: "source-id", claim: "来源支持的事实或观点", excerpt: "可选短摘录" }],
        onScreenText: ["屏幕短文案"],
        visualIntent: {
          layout: "title | quote | comparison | timeline | flow | data | checklist | conclusion",
          description: "本节拍屏幕新增或变化的内容",
          emphasis: ["强调词"],
          motion: "reveal | compare | sequence | highlight | none"
        },
        estimatedDurationSeconds: 6
      },
      existing_beats: timeline.beats.map((beat) => ({
        narration: beat.narration,
        onScreenText: beat.onScreenText,
        sourceIds: beat.sourceIds,
        evidence: beat.evidence.map((item) => ({ sourceId: item.sourceId, claim: item.claim }))
      })),
      insight: input.insight,
      supplied_sources: sources.map((source) => ({
        id: source.id,
        title: source.title,
        summary: source.summary,
        evidence: source.evidence,
        key_points: source.key_points,
        important_quotes: source.important_quotes
      }))
    },
    null,
    2
  );
}

function buildWritingPrompt(input: ScriptWritingInput, sources: ScriptEvidenceSource[]) {
  const targetDurationSeconds = durationSeconds(input.request.duration);
  const requiredBeatCount = Math.ceil(targetDurationSeconds / 7);
  return JSON.stringify(
    {
      task: "把已理解的外网素材写成一条可发布的中文原创全动画讲解脚本。",
      audience: input.request.persona,
      style: input.request.style,
      target_duration_seconds: targetDurationSeconds,
      required_beat_count: requiredBeatCount,
      narration_rules: [
        `必须恰好输出 ${requiredBeatCount} 个 beat；每个 beat 只讲一个完整、可口播的判断，常规时长 5–8 秒。`,
        "每个 beat 的 sourceIds 和 evidence 必须只使用 supplied_sources 里的 id；evidence.claim 要说明本句受哪条公开材料支持。",
        "每个 beat 都要给简短 onScreenText 和一个实际会变化的 visualIntent；禁止全屏反复闪烁、空卡片或‘后面的动画会’这类制作说明。",
        "叙事顺序应包括：钩子、问题/背景、证据/比较、中文用户决策框架、边界/限制、结论。",
        "不搬运原视频画面、长句台词或原作者表达；只做原创中文解释。"
      ],
      output_schema: {
        title: "中文标题",
        hook: "开场的一句口播",
        beats: [
          {
            narration: "本 beat 的中文口播",
            sourceIds: ["source-id"],
            evidence: [{ sourceId: "source-id", claim: "由来源支持的简短事实或观点", excerpt: "可选的短摘录" }],
            onScreenText: ["屏幕短文案，最多 4 条"],
            visualIntent: {
              layout: "title | quote | comparison | timeline | flow | data | checklist | conclusion",
              description: "这句说话时屏幕新增或变化的内容",
              emphasis: ["需要强调的关键词"],
              motion: "reveal | compare | sequence | highlight | none"
            },
            estimatedDurationSeconds: 5
          }
        ]
      },
      insight: input.insight,
      supplied_sources: sources.map((source) => ({
        id: source.id,
        title: source.title,
        summary: source.summary,
        evidence: source.evidence,
        key_points: source.key_points,
        important_quotes: source.important_quotes
      }))
    },
    null,
    2
  );
}

function normalizeGeneratedTimeline(raw: unknown, input: ScriptWritingInput, sources: ScriptEvidenceSource[]): NarrativeTimeline {
  const draft = asRecord(raw);
  const rawBeats = Array.isArray(draft.beats) ? draft.beats : [];
  if (!rawBeats.length) {
    return buildBlockedPreview(input, sources, "智能编剧没有返回可用的逐句脚本，不能进入正式配音或渲染。");
  }

  const allowedSourceIds = new Set(sources.map((source) => source.id));
  const beats = rawBeats.slice(0, 160).map((rawBeat, index) => normalizeBeat(rawBeat, index, allowedSourceIds));
  const targetDurationSeconds = durationSeconds(input.request.duration);
  const estimatedDurationSeconds = sumBeatDurations(beats);
  const reasons = publicationBlockingReasons(beats, sources, targetDurationSeconds, estimatedDurationSeconds);
  const timeline: NarrativeTimeline = {
    schemaVersion: "1.0",
    mode: "llm",
    publication: reasons.length ? { status: "blocked", reasons } : { status: "ready", reasons: [] },
    title: cleanText(stringValue(draft.title) || `${displayTopic(input.request.topic)}：从热度到判断`, 120),
    hook: cleanText(stringValue(draft.hook) || beats[0]?.narration || "先看真实工作流，再判断值不值得跟进。", 180),
    targetDurationSeconds,
    estimatedDurationSeconds,
    beats,
    fullScript: beats.map((beat) => beat.narration).join("\n")
  };

  const parsed = narrativeTimelineSchema.safeParse(timeline);
  if (parsed.success) return parsed.data;
  return buildBlockedPreview(input, sources, "智能编剧的输出没有通过叙事时间轴校验，不能进入正式配音或渲染。");
}

function normalizeBeat(raw: unknown, index: number, allowedSourceIds: Set<string>): NarrationBeat {
  const draft = asRecord(raw);
  const evidence = normalizeEvidence(draft.evidence, allowedSourceIds);
  const sourceIds = uniqueStrings([
    ...stringArray(draft.sourceIds).filter((sourceId) => allowedSourceIds.has(sourceId)),
    ...evidence.map((item) => item.sourceId)
  ]);
  const narration = cleanText(stringValue(draft.narration) || "这条观点仍需要补充可验证的来源。", 800);
  return {
    id: `beat-${String(index + 1).padStart(3, "0")}`,
    order: index,
    narration,
    sourceIds,
    evidence,
    onScreenText: normalizeOnScreenText(draft.onScreenText, narration),
    visualIntent: normalizeVisualIntent(draft.visualIntent, narration, index),
    estimatedDurationSeconds: normalizeDuration(draft.estimatedDurationSeconds, narration)
  };
}

function normalizeEvidence(raw: unknown, allowedSourceIds: Set<string>): NarrativeEvidence[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const evidence: NarrativeEvidence[] = [];
  for (const item of raw) {
    const value = asRecord(item);
    const sourceId = stringValue(value.sourceId);
    const claim = cleanText(stringValue(value.claim), 280);
    if (!sourceId || !allowedSourceIds.has(sourceId) || !claim) continue;
    const excerpt = cleanText(stringValue(value.excerpt), 420);
    const key = `${sourceId}:${claim}`;
    if (seen.has(key)) continue;
    seen.add(key);
    evidence.push({ sourceId, claim, ...(excerpt ? { excerpt } : {}) });
    if (evidence.length >= 8) break;
  }
  return evidence;
}

function normalizeOnScreenText(raw: unknown, narration: string) {
  const values = uniqueStrings(stringArray(raw).map((value) => cleanText(value, 80))).slice(0, 4);
  return values.length ? values : [compactScreenText(narration)];
}

function normalizeVisualIntent(raw: unknown, narration: string, index: number): NarrativeVisualIntent {
  const draft = asRecord(raw);
  const layout = VISUAL_LAYOUTS.includes(stringValue(draft.layout) as (typeof VISUAL_LAYOUTS)[number])
    ? (stringValue(draft.layout) as NarrativeVisualIntent["layout"])
    : fallbackLayout(index);
  const motion = VISUAL_MOTIONS.includes(stringValue(draft.motion) as (typeof VISUAL_MOTIONS)[number])
    ? (stringValue(draft.motion) as NarrativeVisualIntent["motion"])
    : layout === "comparison"
      ? "compare"
      : layout === "flow" || layout === "timeline"
        ? "sequence"
        : "reveal";
  return {
    layout,
    description: cleanText(stringValue(draft.description) || `围绕“${compactScreenText(narration)}”推进新的画面信息。`, 280),
    emphasis: uniqueStrings(stringArray(draft.emphasis).map((value) => cleanText(value, 64))).slice(0, 5),
    motion
  };
}

function normalizeDuration(raw: unknown, narration: string) {
  const supplied = typeof raw === "number" && Number.isFinite(raw) ? raw : narration.replace(/\s/g, "").length / 5;
  return Number(Math.min(8, Math.max(3, supplied)).toFixed(1));
}

function publicationBlockingReasons(
  beats: NarrationBeat[],
  sources: ScriptEvidenceSource[],
  targetDurationSeconds: number,
  estimatedDurationSeconds: number
) {
  const reasons: string[] = [];
  if (!sources.length) reasons.push("没有可追溯来源，无法生成可发布的证据型脚本。");
  const minimumBeatCount = Math.ceil(targetDurationSeconds / 8);
  if (beats.length < minimumBeatCount) reasons.push(`节拍数量不足：目标时长需要至少 ${minimumBeatCount} 个 3–8 秒内容节拍。`);
  const tolerance = Math.max(12, targetDurationSeconds * 0.07);
  if (Math.abs(estimatedDurationSeconds - targetDurationSeconds) > tolerance) {
    reasons.push(`预估口播 ${estimatedDurationSeconds.toFixed(1)} 秒，未达到目标 ${targetDurationSeconds} 秒的时长范围。`);
  }
  const unsupportedCount = beats.filter((beat) => !beat.sourceIds.length || !beat.evidence.length).length;
  if (unsupportedCount) reasons.push(`${unsupportedCount} 个口播节拍缺少可追溯证据。`);
  const pacingCount = beats.filter((beat) => beat.estimatedDurationSeconds < 3 || beat.estimatedDurationSeconds > 8).length;
  if (pacingCount) reasons.push(`${pacingCount} 个节拍不在 3–8 秒的可视化节奏范围内。`);
  return reasons;
}

function buildBlockedPreview(input: ScriptWritingInput, sources: ScriptEvidenceSource[], reason: string): NarrativeTimeline {
  const firstSource = sources[0];
  const firstEvidence = sourcePreviewEvidence(firstSource);
  const evidence = firstSource && firstEvidence ? [{ sourceId: firstSource.id, claim: firstEvidence }] : [];
  const beat: NarrationBeat = {
    id: "beat-001",
    order: 0,
    narration: "正式脚本尚未完成。请先补齐可用的智能编剧与来源校验，再开始配音和渲染。",
    sourceIds: firstSource ? [firstSource.id] : [],
    evidence,
    onScreenText: ["脚本待完成"],
    visualIntent: {
      layout: "title",
      description: "仅显示草稿状态，不作为正式成片画面。",
      emphasis: ["脚本待完成"],
      motion: "none"
    },
    estimatedDurationSeconds: 5
  };
  const timeline: NarrativeTimeline = {
    schemaVersion: "1.0",
    mode: "offline",
    publication: { status: "blocked", reasons: [reason] },
    title: `${displayTopic(input.request.topic)}：等待正式脚本`,
    hook: "正式脚本待完成，不能进入成片制作。",
    targetDurationSeconds: durationSeconds(input.request.duration),
    estimatedDurationSeconds: beat.estimatedDurationSeconds,
    beats: [beat],
    fullScript: beat.narration
  };
  return narrativeTimelineSchema.parse(timeline);
}

function toWriteResult(timeline: NarrativeTimeline): ScriptWriteResult {
  const legacy = projectTimelineToLegacyScript(timeline);
  return { timeline, legacy, markdown: legacy.markdown, hooks: legacy.hooks, publishCopy: legacy.publishCopy };
}

function projectTimelineToLegacyScript(timeline: NarrativeTimeline): LegacyScriptProjection {
  const chapters = timeline.beats.map((beat) => ({
    chapter_id: beat.id,
    title: beat.onScreenText[0] ?? `第 ${beat.order + 1} 节`,
    duration: beat.estimatedDurationSeconds,
    voiceover: beat.narration,
    key_points: beat.visualIntent.emphasis.length ? beat.visualIntent.emphasis : beat.onScreenText
  }));
  const markdown = [
    `# ${timeline.title}`,
    `> ${timeline.hook}`,
    ...chapters.map((chapter) => `## ${chapter.title}\n${chapter.voiceover}`),
    "## CTA\n关注我，继续拆解真正有用的海外趋势。"
  ].join("\n\n");
  const hooks = {
    hooks: [
      { text: timeline.hook, style: "contrast" as const, score: 90 },
      { text: `${timeline.title}，别只看热度。`, style: "question" as const, score: 84 },
      { text: "用证据和工作流，判断一个新工具值不值得跟。", style: "benefit" as const, score: 88 }
    ]
  };
  const publishCopy = `标题：${timeline.title}\n\n简介：用可追溯来源和中文用户能执行的判断框架，拆解这件事到底值不值得跟进。\n\n标签：#科技解读 #智能工具 #海外趋势 #全动画讲解`;
  return {
    markdown,
    json: {
      title: timeline.title,
      subtitle: "基于可追溯来源的中文判断框架",
      hook: timeline.hook,
      chapters,
      full_script: timeline.fullScript,
      cta: "关注我，继续拆真正有用的海外趋势。",
      estimated_duration_seconds: timeline.estimatedDurationSeconds
    },
    hooks,
    publishCopy
  };
}

function normalizeSources(sources: ScriptEvidenceSource[]) {
  const deduplicated = new Map<string, ScriptEvidenceSource>();
  for (const source of sources) {
    const id = cleanText(source.id, 120);
    if (!id || deduplicated.has(id)) continue;
    deduplicated.set(id, {
      id,
      ...(source.title ? { title: cleanText(source.title, 220) } : {}),
      ...(source.url ? { url: source.url } : {}),
      ...(source.summary ? { summary: cleanText(source.summary, 800) } : {}),
      evidence: stringArray(source.evidence).map((item) => cleanText(item, 280)).filter(Boolean).slice(0, 8),
      key_points: stringArray(source.key_points).map((item) => cleanText(item, 180)).filter(Boolean).slice(0, 8),
      important_quotes: stringArray(source.important_quotes).map((item) => cleanText(item, 280)).filter(Boolean).slice(0, 6)
    });
  }
  return [...deduplicated.values()];
}

function sourcePreviewEvidence(source?: ScriptEvidenceSource) {
  return source?.evidence?.[0] || source?.key_points?.[0] || source?.important_quotes?.[0] || source?.summary;
}

function durationSeconds(duration: ProjectRequest["duration"]) {
  switch (duration) {
    case "3分钟":
      return 180;
    case "8分钟":
      return 480;
    case "10分钟":
      return 600;
    case "5分钟":
    default:
      return 300;
  }
}

function fallbackLayout(index: number): NarrativeVisualIntent["layout"] {
  const layouts: NarrativeVisualIntent["layout"][] = ["title", "comparison", "data", "flow", "quote", "timeline", "checklist", "conclusion"];
  return layouts[index % layouts.length] ?? "comparison";
}

function sumBeatDurations(beats: NarrationBeat[]) {
  return Number(beats.reduce((total, beat) => total + beat.estimatedDurationSeconds, 0).toFixed(3));
}

function compactScreenText(value: string) {
  const compact = cleanText(value.replace(/[。！？!?].*$/u, ""), 40);
  return compact || "关键判断";
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function stringValue(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map(stringValue).filter(Boolean) : [];
}

function uniqueStrings(values: string[]) {
  return [...new Set(values.filter(Boolean))];
}

function cleanText(value: string, maxLength: number) {
  const cleaned = value.replace(/https?:\/\/\S+/gu, "来源链接").replace(/\s+/gu, " ").trim();
  return cleaned.length > maxLength ? `${cleaned.slice(0, Math.max(1, maxLength - 1))}…` : cleaned;
}
