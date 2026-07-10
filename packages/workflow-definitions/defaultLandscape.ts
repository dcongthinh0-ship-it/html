import {
  CATALOG_AGENT_IDS,
  getCatalogAgentSpec,
  type CatalogAgentId
} from "@hot-explainer/agent-catalog";
import {
  validateWorkflowDefinition,
  type WorkflowDefinition,
  type WorkflowDefinitionInput
} from "@hot-explainer/workflow-engine";
import {
  DEFAULT_INSIGHT_DEBATE_POLICY,
  DEFAULT_QA_REWORK_POLICIES,
  DEFAULT_SCRIPT_REVIEW_LOOP_POLICY
} from "./policies";

export const DEFAULT_LANDSCAPE_WORKFLOW_ID = "landscape-explainer";
export const DEFAULT_LANDSCAPE_WORKFLOW_VERSION = "1.0.0";

export const DEFAULT_LANDSCAPE_AGENT_NODE_IDS = {
  director: "director.plan",
  scout: "research.scout",
  researcher: "research.deep",
  "fact-checker": "research.fact-check",
  audience: "research.audience",
  strategist: "insight.strategy",
  counterpoint: "insight.counterpoint",
  writer: "script.write",
  "script-critic": "script.critic",
  "visual-director": "visual.direction",
  storyboard: "visual.storyboard",
  "asset-planner": "visual.asset-plan",
  "voice-director": "audio.voice-direction",
  "qa-director": "quality.director"
} as const satisfies Record<CatalogAgentId, string>;

export const DEFAULT_LANDSCAPE_TOOL_NODE_IDS = [
  "media.asset-materialize",
  "media.voice-synthesize",
  "media.subtitle-align",
  "media.render-compose",
  "media.render-inspect",
  "release.finalize"
] as const;

type NodeInput = WorkflowDefinitionInput["nodes"][number];

export interface DefaultLandscapeWorkflowOptions {
  workflowId?: string;
  version?: string;
  targetDurationSeconds?: number;
  platforms?: readonly string[];
}

function agentNode(
  agentId: CatalogAgentId,
  dependencies: readonly string[],
  objective: string,
  extraInput: Record<string, unknown> = {}
): NodeInput {
  const spec = getCatalogAgentSpec(agentId);
  const retryable = agentId === "scout" || agentId === "researcher" || agentId === "fact-checker" || agentId === "asset-planner";

  return {
    taskNodeId: DEFAULT_LANDSCAPE_AGENT_NODE_IDS[agentId],
    taskType: "agent.execute",
    taskVersion: "1.0.0",
    dependencies: [...dependencies],
    timeoutMs: spec.metadata.budget.timeoutMs,
    retryPolicy: retryable
      ? { maxAttempts: 2, strategy: "exponential", delayMs: 1_000, maxDelayMs: 8_000 }
      : { maxAttempts: 1, strategy: "immediate", delayMs: 0 },
    input: {
      executor: {
        kind: "agent",
        agentId,
        agentVersion: spec.version
      },
      objective,
      budget: {
        maxInputTokens: spec.metadata.budget.maxInputTokens,
        maxOutputTokens: spec.metadata.budget.maxOutputTokens,
        maxModelCalls: spec.metadata.budget.maxModelCalls,
        maxToolCalls: spec.metadata.budget.maxToolCalls,
        maxCostUsd: spec.metadata.budget.estimatedCostCeilingUsd
      },
      outputContract: `${agentId}@${spec.version}`,
      ...extraInput
    }
  };
}

function toolNode(
  taskNodeId: string,
  toolId: string,
  dependencies: readonly string[],
  timeoutMs: number,
  maxAttempts: number,
  objective: string
): NodeInput {
  return {
    taskNodeId,
    taskType: "tool.execute",
    taskVersion: "1.0.0",
    dependencies: [...dependencies],
    timeoutMs,
    retryPolicy: {
      maxAttempts,
      strategy: maxAttempts > 1 ? "exponential" : "immediate",
      delayMs: maxAttempts > 1 ? 1_000 : 0,
      ...(maxAttempts > 1 ? { maxDelayMs: 10_000 } : {})
    },
    input: {
      executor: {
        kind: "tool",
        toolId,
        deterministic: true,
        decisionAuthority: "none"
      },
      objective
    }
  };
}

/**
 * Production workflow for a 16:9 explainer. Loops are bounded policies interpreted by
 * the Director/runner; the stored graph itself remains a valid, resumable DAG.
 */
export function createDefaultLandscapeWorkflowDefinition(
  options: DefaultLandscapeWorkflowOptions = {}
): WorkflowDefinition {
  const targetDurationSeconds = options.targetDurationSeconds ?? 180;
  if (!Number.isInteger(targetDurationSeconds) || targetDurationSeconds < 15 || targetDurationSeconds > 3_600) {
    throw new Error("targetDurationSeconds must be an integer between 15 and 3600");
  }
  const platforms = options.platforms ?? [
    "youtube",
    "tiktok",
    "instagram",
    "x",
    "bilibili",
    "douyin",
    "github",
    "product-hunt",
    "hacker-news",
    "web"
  ];

  const researchRoot = DEFAULT_LANDSCAPE_AGENT_NODE_IDS.director;
  const researchNodes = [
    DEFAULT_LANDSCAPE_AGENT_NODE_IDS.scout,
    DEFAULT_LANDSCAPE_AGENT_NODE_IDS.researcher,
    DEFAULT_LANDSCAPE_AGENT_NODE_IDS["fact-checker"],
    DEFAULT_LANDSCAPE_AGENT_NODE_IDS.audience
  ];

  return validateWorkflowDefinition({
    schemaVersion: "1",
    workflowId: options.workflowId ?? DEFAULT_LANDSCAPE_WORKFLOW_ID,
    version: options.version ?? DEFAULT_LANDSCAPE_WORKFLOW_VERSION,
    description: "Director-managed multi-agent workflow for a polished 16:9 source-led explainer video.",
    nodes: [
      agentNode("director", [], "读取用户目标和上传资产，制定有预算、有证据、可恢复的执行计划。", {
        managementMode: "director-managed",
        targetDurationSeconds,
        aspectRatio: "16:9"
      }),

      // These four branches deliberately start together; each studies a different surface.
      agentNode("scout", [researchRoot], "跨平台发现并去重候选素材，保留平台诊断和来源链。", {
        platforms: [...platforms]
      }),
      agentNode("researcher", [researchRoot], "并行深读用户输入、上传文件和已有来源，形成证据化研究摘要。"),
      agentNode("fact-checker", [researchRoot], "并行核验初始主张、来源元数据与高风险陈述，未知事实不得猜测。"),
      agentNode("audience", [researchRoot], "从最终观看者角度提炼需求、反感点、理解门槛和好奇触发点。"),

      agentNode("strategist", researchNodes, "汇总研究分支，提出原创核心判断、叙事角度和差异化策略。", {
        debatePolicy: DEFAULT_INSIGHT_DEBATE_POLICY
      }),
      agentNode("counterpoint", [DEFAULT_LANDSCAPE_AGENT_NODE_IDS.strategist], "用最强反方观点攻击策略，给出证据缺口和可执行修订。", {
        debatePolicy: DEFAULT_INSIGHT_DEBATE_POLICY
      }),

      agentNode("writer", [
        DEFAULT_LANDSCAPE_AGENT_NODE_IDS.counterpoint,
        DEFAULT_LANDSCAPE_AGENT_NODE_IDS["fact-checker"],
        DEFAULT_LANDSCAPE_AGENT_NODE_IDS.audience
      ], "依据通过辩论的判断和事实证据生成原创中文口播脚本。", {
        targetDurationSeconds,
        reviewLoopPolicy: DEFAULT_SCRIPT_REVIEW_LOOP_POLICY
      }),
      agentNode("script-critic", [DEFAULT_LANDSCAPE_AGENT_NODE_IDS.writer], "检查事实、结构、原创性、用户价值和节奏；不达标时给 Writer 定向返工。", {
        reviewLoopPolicy: DEFAULT_SCRIPT_REVIEW_LOOP_POLICY
      }),

      agentNode("visual-director", [DEFAULT_LANDSCAPE_AGENT_NODE_IDS["script-critic"]], "把通过审查的脚本变成统一、清晰、可执行的 16:9 视觉语言。"),
      agentNode("storyboard", [
        DEFAULT_LANDSCAPE_AGENT_NODE_IDS["script-critic"],
        DEFAULT_LANDSCAPE_AGENT_NODE_IDS["visual-director"]
      ], "生成时间连续、旁白对齐、逐镜头可执行的结构化分镜。"),
      agentNode("asset-planner", [
        DEFAULT_LANDSCAPE_AGENT_NODE_IDS.storyboard,
        DEFAULT_LANDSCAPE_AGENT_NODE_IDS.scout
      ], "为每个镜头分配可追溯来源素材或原创图形，并标出许可和资产缺口。"),
      agentNode("voice-director", [DEFAULT_LANDSCAPE_AGENT_NODE_IDS["script-critic"]], "选择可试听的真实声音，规划语速、重音、停顿和分段。"),

      toolNode(
        "media.asset-materialize",
        "media.asset.materialize",
        [DEFAULT_LANDSCAPE_AGENT_NODE_IDS["asset-planner"]],
        600_000,
        2,
        "按资产计划下载、校验或生成镜头素材；工具只执行明确计划，不自行改写创意。"
      ),
      toolNode(
        "media.voice-synthesize",
        "media.voice.synthesize",
        [DEFAULT_LANDSCAPE_AGENT_NODE_IDS["voice-director"]],
        480_000,
        2,
        "按确认的 voiceId 和分段确定性生成配音，禁止用同一音频冒充不同声音。"
      ),
      toolNode(
        "media.subtitle-align",
        "media.subtitle.align",
        ["media.voice-synthesize", DEFAULT_LANDSCAPE_AGENT_NODE_IDS.storyboard],
        300_000,
        2,
        "依据实际音频时间戳生成并校验字幕，不让模型自由猜测时间轴。"
      ),
      toolNode(
        "media.render-compose",
        "media.render.compose",
        ["media.asset-materialize", "media.voice-synthesize", "media.subtitle-align"],
        1_200_000,
        2,
        "用已确认分镜、素材、配音和字幕渲染 16:9 成片。"
      ),
      toolNode(
        "media.render-inspect",
        "media.inspect",
        ["media.render-compose"],
        300_000,
        2,
        "确定性提取黑帧、静音、时长、分辨率、响度和字幕越界指标。"
      ),

      agentNode("qa-director", [
        DEFAULT_LANDSCAPE_AGENT_NODE_IDS["fact-checker"],
        DEFAULT_LANDSCAPE_AGENT_NODE_IDS["script-critic"],
        DEFAULT_LANDSCAPE_AGENT_NODE_IDS["asset-planner"],
        DEFAULT_LANDSCAPE_AGENT_NODE_IDS["voice-director"],
        "media.asset-materialize",
        "media.subtitle-align",
        "media.render-inspect"
      ], "综合 facts/script/visual/audio/render 检查，批准发布或只返工命中的阶段。", {
        decisionSchema: "qa-targeted-rework-decision@1.0.0",
        reworkPolicies: DEFAULT_QA_REWORK_POLICIES
      }),
      toolNode(
        "release.finalize",
        "release.finalize",
        [DEFAULT_LANDSCAPE_AGENT_NODE_IDS["qa-director"]],
        60_000,
        1,
        "只有 QADirector 明确批准后才复制最终成片和用户可见结果。"
      )
    ]
  });
}

export function assertDefaultWorkflowCoversCatalog(): void {
  for (const agentId of CATALOG_AGENT_IDS) {
    if (DEFAULT_LANDSCAPE_AGENT_NODE_IDS[agentId] === undefined) {
      throw new Error(`Default landscape workflow does not map catalog agent ${agentId}`);
    }
  }
}
