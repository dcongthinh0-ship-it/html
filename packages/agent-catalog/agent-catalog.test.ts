import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ToolRegistry,
  executeAgent,
  type AgentContext
} from "@hot-explainer/agent-runtime";
import {
  CATALOG_AGENT_IDS,
  CATALOG_AGENT_VERSION,
  createDefaultAgentRegistry,
  createDefaultSkillRegistry,
  scoutOutputSchema,
  writerOutputSchema
} from "./index";

test("default catalog registers all fourteen versioned agents and skills", () => {
  const agents = createDefaultAgentRegistry();
  const skills = createDefaultSkillRegistry();

  assert.equal(agents.list().length, 14);
  assert.equal(skills.list().length, 14);
  assert.deepEqual(agents.list().map((agent) => agent.id).sort(), [...CATALOG_AGENT_IDS].sort());
  assert.ok(agents.list().every((agent) => agent.version === CATALOG_AGENT_VERSION));
  assert.ok(skills.list().every((skill) => skill.version === CATALOG_AGENT_VERSION));
  assert.ok(skills.has("skill.qa-director", "1.0.0"));
});

test("every agent exposes explicit budget and quality metadata", () => {
  const agents = createDefaultAgentRegistry();

  for (const agent of agents.list()) {
    const budget = agent.metadata?.budget as Record<string, number>;
    const quality = agent.metadata?.quality as {
      minimumScore: number;
      dimensions: string[];
      requiresEvidence: boolean;
    };
    assert.ok(budget.maxInputTokens > 0, `${agent.id} input budget`);
    assert.ok(budget.maxOutputTokens > 0, `${agent.id} output budget`);
    assert.ok(budget.timeoutMs > 0, `${agent.id} timeout budget`);
    assert.ok(budget.estimatedCostCeilingUsd >= 0, `${agent.id} cost budget`);
    assert.ok(quality.minimumScore > 0 && quality.minimumScore <= 1, `${agent.id} quality`);
    assert.ok(quality.dimensions.length > 0, `${agent.id} quality dimensions`);
    assert.equal(typeof quality.requiresEvidence, "boolean");
  }
});

test("an injected fallback executor wraps an existing function and keeps structured output", async () => {
  const agents = createDefaultAgentRegistry({
    fallbackExecutors: {
      writer: (rawInput) => {
        const input = rawInput as { topic: string; durationSeconds: number };
        return {
          title: `看懂${input.topic}`,
          hook: "先看结论。",
          sections: [{
            id: "section-1",
            purpose: "说明结论",
            narration: "这是由注入的本地旧函数生成的结构化段落。",
            evidenceClaims: []
          }],
          fullScript: "这是由注入的本地旧函数生成的结构化段落。",
          estimatedDurationSeconds: input.durationSeconds
        };
      }
    }
  });

  const result = await executeAgent(agents.require("writer"), {
    topic: "智能体",
    thesis: "智能体需要可审计流程。",
    durationSeconds: 60,
    audienceInsights: [],
    evidence: []
  }, createContext());

  assert.equal(result.status, "succeeded");
  if (result.status !== "succeeded") return;
  const output = writerOutputSchema.parse(result.output);
  assert.equal(output.title, "看懂智能体");
  assert.equal(result.metadata?.executionMode, "injected-fallback");
  assert.equal(result.usage.modelCalls, 0);
});

test("missing executors use a deterministic safe fallback without fake results", async () => {
  const agents = createDefaultAgentRegistry();
  const result = await executeAgent(agents.require("scout"), {
    query: "智能视频工具",
    platforms: ["youtube", "bilibili"],
    limitPerPlatform: 5,
    language: "zh-CN"
  }, createContext());

  assert.equal(result.status, "succeeded");
  if (result.status !== "succeeded") return;
  const output = scoutOutputSchema.parse(result.output);
  assert.deepEqual(output.candidates, []);
  assert.equal(output.needsProvider, true);
  assert.equal(output.diagnostics.length, 2);
  assert.equal(output.diagnostics.every((item) => item.status === "unavailable"), true);
  assert.equal(result.metadata?.executionMode, "safe-fallback");
  assert.equal(result.usage.modelCalls, 0);
  assert.match(result.warnings[0] ?? "", /no model or network call/i);
});

test("structured output validation rejects a malformed injected result", async () => {
  const agents = createDefaultAgentRegistry({
    fallbackExecutors: { writer: () => ({ title: "missing fields" }) }
  });
  const result = await executeAgent(agents.require("writer"), {
    topic: "测试",
    thesis: "测试结构化输出",
    durationSeconds: 60
  }, createContext());

  assert.equal(result.status, "failed");
  assert.equal(result.error?.code, "invalid_output");
});

test("all fourteen built-in safe fallbacks satisfy their own output contract", async () => {
  const agents = createDefaultAgentRegistry();
  const writer = {
    title: "测试标题",
    hook: "测试钩子",
    sections: [{
      id: "section-1",
      purpose: "测试目的",
      narration: "测试旁白",
      evidenceClaims: []
    }],
    fullScript: "测试旁白",
    estimatedDurationSeconds: 30
  };
  const visualDirection = {
    visualLanguage: "测试视觉语言",
    palette: ["#111111", "#ffffff"],
    typography: [],
    shotRules: [],
    forbiddenPatterns: [],
    transitionStyle: "淡入"
  };
  const scenes = [{
    sceneId: "scene-1",
    startSeconds: 0,
    endSeconds: 30,
    narration: "测试旁白",
    visualIntent: "测试视觉",
    layout: "center-card",
    onScreenText: ["测试"],
    assetQueries: []
  }];
  const inputs: Record<string, unknown> = {
    director: { projectId: "p1", goal: "制作视频" },
    scout: { query: "智能体", platforms: ["youtube"] },
    researcher: { topic: "智能体", candidates: [] },
    "fact-checker": { claims: ["需要核验的事实"], evidence: [] },
    strategist: { topic: "智能体", researchSummary: "研究摘要", audience: "普通用户" },
    audience: { topic: "智能体", audience: "普通用户" },
    counterpoint: { thesis: "智能体需要可审计流程" },
    writer: { topic: "智能体", thesis: "智能体需要可审计流程", durationSeconds: 60 },
    "script-critic": { script: writer },
    "visual-director": { script: writer },
    storyboard: { script: writer, visualDirection },
    "asset-planner": { scenes },
    "voice-director": { script: writer },
    "qa-director": { artifacts: [] }
  };

  for (const id of CATALOG_AGENT_IDS) {
    const result = await executeAgent(agents.require(id), inputs[id], createContext());
    assert.equal(result.status, "succeeded", `${id}: ${result.error?.message ?? "unexpected status"}`);
  }
});

function createContext(): AgentContext {
  let tick = 0;
  return {
    project: {
      projectId: "project-test",
      get: async () => undefined,
      set: async () => undefined
    },
    run: {
      runId: "run-test",
      now: () => new Date(1_000 + tick++ * 5),
      emit: () => undefined
    },
    tools: new ToolRegistry()
  };
}
