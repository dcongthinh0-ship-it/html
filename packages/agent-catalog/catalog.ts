import type { ZodTypeAny } from "zod";
import {
  assetPlannerInputSchema,
  assetPlannerOutputSchema,
  audienceInputSchema,
  audienceOutputSchema,
  counterpointInputSchema,
  counterpointOutputSchema,
  directorInputSchema,
  directorOutputSchema,
  factCheckerInputSchema,
  factCheckerOutputSchema,
  qaDirectorInputSchema,
  qaDirectorOutputSchema,
  researcherInputSchema,
  researcherOutputSchema,
  scoutInputSchema,
  scoutOutputSchema,
  scriptCriticInputSchema,
  scriptCriticOutputSchema,
  storyboardInputSchema,
  storyboardOutputSchema,
  strategistInputSchema,
  strategistOutputSchema,
  visualDirectorInputSchema,
  visualDirectorOutputSchema,
  voiceDirectorInputSchema,
  voiceDirectorOutputSchema,
  writerInputSchema,
  writerOutputSchema,
  type AssetPlannerInput,
  type AudienceInput,
  type CounterpointInput,
  type DirectorInput,
  type FactCheckerInput,
  type QADirectorInput,
  type ResearcherInput,
  type ScoutInput,
  type ScriptCriticInput,
  type StoryboardInput,
  type StrategistInput,
  type VisualDirectorInput,
  type VoiceDirectorInput,
  type WriterInput
} from "./schemas";

export const CATALOG_AGENT_VERSION = "1.0.0";

export const CATALOG_AGENT_IDS = [
  "director",
  "scout",
  "researcher",
  "fact-checker",
  "strategist",
  "audience",
  "counterpoint",
  "writer",
  "script-critic",
  "visual-director",
  "storyboard",
  "asset-planner",
  "voice-director",
  "qa-director"
] as const;

export type CatalogAgentId = typeof CATALOG_AGENT_IDS[number];

export interface AgentBudgetMetadata {
  readonly maxInputTokens: number;
  readonly maxOutputTokens: number;
  readonly maxModelCalls: number;
  readonly maxToolCalls: number;
  readonly timeoutMs: number;
  readonly estimatedCostCeilingUsd: number;
}

export interface AgentQualityMetadata {
  readonly minimumScore: number;
  readonly dimensions: readonly string[];
  readonly requiresEvidence: boolean;
  readonly humanReviewWhenBelow: number;
}

export interface CatalogAgentMetadata {
  readonly role: CatalogAgentId;
  readonly skill: Readonly<{ id: string; version: string }>;
  readonly budget: AgentBudgetMetadata;
  readonly quality: AgentQualityMetadata;
}

export interface CatalogAgentSpec {
  readonly id: CatalogAgentId;
  readonly version: string;
  readonly name: string;
  readonly description: string;
  readonly inputSchema: ZodTypeAny;
  readonly outputSchema: ZodTypeAny;
  readonly instructions: string;
  readonly requiredTools: readonly string[];
  readonly metadata: CatalogAgentMetadata;
  readonly safeFallback: (input: unknown) => unknown;
}

const sharedQuality = (
  dimensions: readonly string[],
  requiresEvidence = false,
  minimumScore = 0.75
): AgentQualityMetadata => Object.freeze({
  minimumScore,
  dimensions: Object.freeze([...dimensions]),
  requiresEvidence,
  humanReviewWhenBelow: minimumScore
});

const budget = (
  maxInputTokens: number,
  maxOutputTokens: number,
  maxModelCalls: number,
  maxToolCalls: number,
  timeoutMs: number,
  estimatedCostCeilingUsd: number
): AgentBudgetMetadata => Object.freeze({
  maxInputTokens,
  maxOutputTokens,
  maxModelCalls,
  maxToolCalls,
  timeoutMs,
  estimatedCostCeilingUsd
});

function spec(
  value: Omit<CatalogAgentSpec, "version" | "metadata"> & {
    budget: AgentBudgetMetadata;
    quality: AgentQualityMetadata;
  }
): CatalogAgentSpec {
  const { budget: agentBudget, quality, ...definition } = value;
  return Object.freeze({
    ...definition,
    version: CATALOG_AGENT_VERSION,
    metadata: Object.freeze({
      role: definition.id,
      skill: Object.freeze({ id: `skill.${definition.id}`, version: CATALOG_AGENT_VERSION }),
      budget: agentBudget,
      quality
    })
  });
}

export const CATALOG_AGENT_SPECS: readonly CatalogAgentSpec[] = Object.freeze([
  spec({
    id: "director",
    name: "Director",
    description: "把用户目标拆成可恢复、可审计的多智能体执行计划。",
    inputSchema: directorInputSchema,
    outputSchema: directorOutputSchema,
    instructions: "先识别目标和缺失输入，再按依赖关系安排专业智能体。不得把未执行节点描述成已完成。",
    requiredTools: [],
    budget: budget(8_000, 2_000, 2, 8, 60_000, 0.08),
    quality: sharedQuality(["plan-completeness", "dependency-correctness", "risk-control"]),
    safeFallback: ((input: DirectorInput) => ({
      status: "needs_input",
      plan: [],
      risks: ["尚未注入 Director 执行器，未启动任何下游任务。"],
      nextAction: `为项目 ${input.projectId} 注入 Director 执行器后规划：${input.goal}`
    })) as (input: unknown) => unknown
  }),
  spec({
    id: "scout",
    name: "Scout",
    description: "跨平台发现候选素材并保留各平台检索诊断。",
    inputSchema: scoutInputSchema,
    outputSchema: scoutOutputSchema,
    instructions: "并行搜索允许的平台，保留原始链接与平台信息，去重后按相关性排序；平台不可用时要明确诊断。",
    requiredTools: ["social.search"],
    budget: budget(5_000, 3_000, 1, 40, 90_000, 0.12),
    quality: sharedQuality(["coverage", "relevance", "traceability"], true, 0.8),
    safeFallback: ((input: ScoutInput) => ({
      candidates: [],
      searchedPlatforms: input.platforms,
      diagnostics: input.platforms.map((platform) => ({
        platform,
        status: "unavailable" as const,
        message: "尚未注入该平台搜索 provider。"
      })),
      needsProvider: true
    })) as (input: unknown) => unknown
  }),
  spec({
    id: "researcher",
    name: "Researcher",
    description: "读取候选素材并形成可追溯研究结论。",
    inputSchema: researcherInputSchema,
    outputSchema: researcherOutputSchema,
    instructions: "区分来源事实、推断和未解问题；每个关键结论都应尽量绑定来源证据。",
    requiredTools: ["source.read"],
    budget: budget(24_000, 6_000, 4, 16, 180_000, 0.35),
    quality: sharedQuality(["depth", "evidence-linkage", "uncertainty"], true, 0.82),
    safeFallback: ((input: ResearcherInput) => ({
      summary: `尚未执行「${input.topic}」的素材读取，不能生成研究结论。`,
      findings: [],
      evidence: [],
      openQuestions: input.questions.length ? input.questions : ["需要注入本地研究执行器并读取候选来源。"]
    })) as (input: unknown) => unknown
  }),
  spec({
    id: "fact-checker",
    name: "FactChecker",
    description: "核验脚本事实与证据之间的支持关系。",
    inputSchema: factCheckerInputSchema,
    outputSchema: factCheckerOutputSchema,
    instructions: "没有证据时必须判为 unknown，不得用语言流畅度代替事实支持。",
    requiredTools: ["evidence.verify"],
    budget: budget(18_000, 5_000, 3, 20, 180_000, 0.3),
    quality: sharedQuality(["claim-coverage", "evidence-strength", "calibration"], true, 0.85),
    safeFallback: ((input: FactCheckerInput) => ({
      verdicts: input.claims.map((claim) => ({
        claim,
        verdict: "unknown" as const,
        confidence: 0,
        reason: "未注入事实核验执行器，不能确认该陈述。",
        sourceIds: []
      })),
      overallRisk: "high",
      unresolvedClaims: input.claims
    })) as (input: unknown) => unknown
  }),
  spec({
    id: "strategist",
    name: "Strategist",
    description: "把研究结果转成原创选题角度和叙事策略。",
    inputSchema: strategistInputSchema,
    outputSchema: strategistOutputSchema,
    instructions: "优先形成面向目标观众的独立判断，避免对原素材做逐句改写。",
    requiredTools: [],
    budget: budget(12_000, 4_000, 3, 2, 90_000, 0.18),
    quality: sharedQuality(["originality", "audience-fit", "narrative-clarity"]),
    safeFallback: ((input: StrategistInput) => ({
      thesis: `需要进一步研究后再确定「${input.topic}」的核心判断。`,
      angles: [],
      narrativeArc: ["问题", "证据", "判断", "行动建议"],
      differentiation: "尚未注入策略执行器，当前只保留安全叙事骨架。",
      recommendation: "revise"
    })) as (input: unknown) => unknown
  }),
  spec({
    id: "audience",
    name: "Audience",
    description: "从真实用户视角检查需求、反感点与理解成本。",
    inputSchema: audienceInputSchema,
    outputSchema: audienceOutputSchema,
    instructions: "站在最终观看者角度表达，不展示内部运行日志或工程术语。",
    requiredTools: [],
    budget: budget(7_000, 3_000, 2, 0, 60_000, 0.1),
    quality: sharedQuality(["empathy", "specificity", "comprehension"]),
    safeFallback: ((input: AudienceInput) => ({
      needs: [`快速理解「${input.topic}」与自己的关系。`],
      objections: ["不想看到系统日志、运行错误或内部处理细节。"],
      curiosityTriggers: ["能直接看到素材、结论和最终作品。"],
      comprehensionRisks: ["术语过多会削弱理解。"],
      preferredTone: `面向${input.audience}，简洁、可信、非工程化`
    })) as (input: unknown) => unknown
  }),
  spec({
    id: "counterpoint",
    name: "Counterpoint",
    description: "主动攻击论点中的偏差、盲点与证据缺口。",
    inputSchema: counterpointInputSchema,
    outputSchema: counterpointOutputSchema,
    instructions: "提出最强反方观点，并把攻击转化为可执行修订，不制造无依据争议。",
    requiredTools: [],
    budget: budget(10_000, 4_000, 2, 2, 75_000, 0.14),
    quality: sharedQuality(["adversarial-strength", "fairness", "actionability"]),
    safeFallback: ((input: CounterpointInput) => ({
      counterarguments: [`「${input.thesis}」仍可能受样本偏差影响。`],
      weakAssumptions: ["现有支持性陈述未经过独立核验。"],
      missingEvidence: ["需要可追溯的反例与独立来源。"],
      recommendedRevisions: ["降低结论强度并明确适用条件。"],
      robustnessScore: 25
    })) as (input: unknown) => unknown
  }),
  spec({
    id: "writer",
    name: "Writer",
    description: "生成面向用户的原创中文口播脚本。",
    inputSchema: writerInputSchema,
    outputSchema: writerOutputSchema,
    instructions: "脚本要有钩子、清晰论点和可追溯证据，不照搬来源表达，不写内部运行状态。",
    requiredTools: [],
    budget: budget(20_000, 8_000, 4, 2, 150_000, 0.32),
    quality: sharedQuality(["clarity", "originality", "retention", "evidence-use"], true, 0.82),
    safeFallback: ((input: WriterInput) => {
      const narration = `${input.thesis} 当前仍需补充研究和核验，以下内容仅作为结构占位，不能直接发布。`;
      return {
        title: `${input.topic}：待研究的判断框架`,
        hook: `关于${input.topic}，先不要急着下结论。`,
        sections: [{ id: "section-1", purpose: "建立安全占位结构", narration, evidenceClaims: [] }],
        fullScript: narration,
        estimatedDurationSeconds: Math.min(input.durationSeconds, Math.max(15, narration.length / 3.5))
      };
    }) as (input: unknown) => unknown
  }),
  spec({
    id: "script-critic",
    name: "ScriptCritic",
    description: "按发布标准审查脚本并生成明确返工建议。",
    inputSchema: scriptCriticInputSchema,
    outputSchema: scriptCriticOutputSchema,
    instructions: "分别检查事实、结构、原创性、用户价值和节奏；低于门槛必须返工。",
    requiredTools: [],
    budget: budget(16_000, 5_000, 3, 2, 90_000, 0.2),
    quality: sharedQuality(["diagnostic-precision", "release-safety", "revision-value"], true, 0.85),
    safeFallback: ((input: ScriptCriticInput) => ({
      score: 0,
      passed: false,
      problems: [{ severity: "error", message: "未注入脚本审查执行器，不能通过发布门槛。" }],
      revisions: [`完成审查并达到 ${input.minimumScore} 分后再进入分镜。`],
      strengths: []
    })) as (input: unknown) => unknown
  }),
  spec({
    id: "visual-director",
    name: "VisualDirector",
    description: "把脚本转成一致、可执行的视觉语言与镜头规则。",
    inputSchema: visualDirectorInputSchema,
    outputSchema: visualDirectorOutputSchema,
    instructions: "一屏只表达一个判断，视觉服务口播，保持安全区与品牌一致性。",
    requiredTools: [],
    budget: budget(14_000, 5_000, 3, 4, 90_000, 0.22),
    quality: sharedQuality(["visual-coherence", "readability", "production-feasibility"]),
    safeFallback: ((input: VisualDirectorInput) => ({
      visualLanguage: "简洁信息卡、流程图与对比结构，所有画面均为原创模板表达。",
      palette: [input.brand.primaryColor, "#111827", "#F5EFE4"],
      typography: ["大标题短句化", "底部字幕不遮挡主体"],
      shotRules: ["一镜一观点", `保持 ${input.brand.aspectRatio} 安全区`],
      forbiddenPatterns: ["原视频画面复刻", "大段文字堆屏", "内部日志展示"],
      transitionStyle: "短促淡入与位移"
    })) as (input: unknown) => unknown
  }),
  spec({
    id: "storyboard",
    name: "Storyboard",
    description: "生成逐镜头、带时间和资产需求的结构化分镜。",
    inputSchema: storyboardInputSchema,
    outputSchema: storyboardOutputSchema,
    instructions: "镜头时间连续、旁白与画面意图对应；只引用已知模板和可追溯资产需求。",
    requiredTools: [],
    budget: budget(24_000, 8_000, 4, 6, 150_000, 0.35),
    quality: sharedQuality(["timing", "narration-alignment", "shot-variety", "feasibility"], true, 0.82),
    safeFallback: ((input: StoryboardInput) => ({
      scenes: [{
        sceneId: "scene-1",
        startSeconds: 0,
        endSeconds: Math.max(1, input.script.estimatedDurationSeconds),
        narration: input.script.fullScript,
        visualIntent: "用占位信息卡展示待确认脚本，禁止直接发布。",
        layout: "center-card",
        onScreenText: [input.script.title],
        assetQueries: []
      }],
      totalDurationSeconds: Math.max(1, input.script.estimatedDurationSeconds)
    })) as (input: unknown) => unknown
  }),
  spec({
    id: "asset-planner",
    name: "AssetPlanner",
    description: "为每个镜头规划来源素材、原创图形和缺口。",
    inputSchema: assetPlannerInputSchema,
    outputSchema: assetPlannerOutputSchema,
    instructions: "优先使用有来源和许可信息的资产；无法确认授权时选择原创图形或标记缺口。",
    requiredTools: ["asset.search", "asset.inspect"],
    budget: budget(12_000, 5_000, 2, 30, 120_000, 0.18),
    quality: sharedQuality(["shot-coverage", "license-safety", "asset-fit"], true, 0.85),
    safeFallback: ((input: AssetPlannerInput) => ({
      assignments: input.scenes.map((scene) => ({
        sceneId: scene.sceneId,
        assetType: "none" as const,
        promptOrQuery: scene.assetQueries[0] ?? scene.visualIntent,
        licenseNote: "尚未注入资产执行器，不得使用未核验素材。"
      })),
      gaps: input.scenes.map((scene) => `镜头 ${scene.sceneId} 尚未分配已核验资产。`),
      estimatedAssetCount: input.scenes.length
    })) as (input: unknown) => unknown
  }),
  spec({
    id: "voice-director",
    name: "VoiceDirector",
    description: "规划可试听、可替换的配音角色、节奏和强调。",
    inputSchema: voiceDirectorInputSchema,
    outputSchema: voiceDirectorOutputSchema,
    instructions: "声音选择必须可预览；按语义切分段落并标注重音和停顿，不把同一音频冒充不同声音。",
    requiredTools: ["voice.list", "voice.preview"],
    budget: budget(10_000, 5_000, 2, 12, 90_000, 0.16),
    quality: sharedQuality(["voice-fit", "segment-rhythm", "preview-integrity"]),
    safeFallback: ((input: VoiceDirectorInput) => ({
      provider: "not-configured",
      voiceId: input.preferences.voiceId ?? "preview-required",
      style: `${input.preferences.tone}；${input.preferences.pace} 语速`,
      segments: input.script.sections.map((section, index) => ({
        id: `voice-${index + 1}`,
        text: section.narration,
        pace: input.preferences.pace === "slow" ? 0.9 : input.preferences.pace === "fast" ? 1.1 : 1,
        emphasis: [],
        pauseAfterMs: 350
      })),
      requiresPreview: true
    })) as (input: unknown) => unknown
  }),
  spec({
    id: "qa-director",
    name: "QADirector",
    description: "汇总事实、脚本、画面、声音、字幕和渲染检查并决定是否发布。",
    inputSchema: qaDirectorInputSchema,
    outputSchema: qaDirectorOutputSchema,
    instructions: "任何阻断问题都不能批准发布；用户界面只呈现可理解的问题与修复建议，不展示堆栈。",
    requiredTools: ["media.inspect"],
    budget: budget(14_000, 5_000, 3, 20, 150_000, 0.2),
    quality: sharedQuality(["check-coverage", "release-safety", "user-facing-clarity"], true, 0.9),
    safeFallback: ((input: QADirectorInput) => ({
      score: 0,
      passed: false,
      issues: [{ severity: "blocking", message: "未注入最终质量检查执行器，不能批准发布。" }],
      recommendations: [
        ...input.artifacts.filter((item) => item.status !== "ready").map((item) => `补齐 ${item.type}：${item.id}`),
        "执行完整成片检查后再发布。"
      ],
      releaseDecision: "revise"
    })) as (input: unknown) => unknown
  })
]);

export function getCatalogAgentSpec(id: CatalogAgentId): CatalogAgentSpec {
  const result = CATALOG_AGENT_SPECS.find((item) => item.id === id);
  if (!result) throw new Error(`Unknown catalog agent: ${id}`);
  return result;
}
