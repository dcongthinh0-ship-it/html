import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { LLMCallOptions, LLMMessage, LLMResponse } from "@hot-explainer/llm";
import type { ProjectRequest } from "@hot-explainer/shared";
import { writeScript, type ScriptLLMClient, type ScriptWritingInput } from "./ScriptAgent";

const request: ProjectRequest = {
  topic: "AI 视频工具",
  target_platform: "B站",
  duration: "3分钟",
  language: "中文",
  style: "技术解释",
  persona: "懂技术的朋友",
  time_range: "最近30天",
  source_platforms: ["YouTube", "GitHub"],
  output_format: "landscape_16_9",
  full_animation: true
};

const input: ScriptWritingInput = {
  request,
  insight: {
    main_argument: "判断视频工具，重点不是生成速度，而是能否减少返工。",
    audience_pain_point: "中文创作者想知道到底该不该把它放进工作流。",
    domestic_angle: "先看它替代哪一步，再看它的成本和稳定性。"
  },
  sources: [
    {
      id: "source-demo",
      title: "公开产品演示",
      summary: "演示展示了从脚本到初稿的自动化流程。",
      evidence: ["公开演示显示工具可以从脚本生成初稿。"],
      key_points: ["仍需要人工确认素材和镜头。"]
    }
  ]
};

class FakeRouter implements ScriptLLMClient {
  constructor(private readonly content: string) {}

  async generate(_messages: LLMMessage[], _options: LLMCallOptions): Promise<LLMResponse> {
    return { model: "test-model", content: this.content };
  }
}

class QueueRouter implements ScriptLLMClient {
  calls: Array<{ messages: LLMMessage[]; options: LLMCallOptions }> = [];

  constructor(private readonly contents: string[]) {}

  async generate(messages: LLMMessage[], options: LLMCallOptions): Promise<LLMResponse> {
    this.calls.push({ messages, options });
    const content = this.contents.shift();
    if (!content) throw new Error("Unexpected extra model call");
    return { model: "test-model", content };
  }
}

function readyDraft() {
  return {
    title: "视频工具该不该进工作流？",
    hook: "别先看生成速度，先看它能不能少返工。",
    beats: Array.from({ length: 30 }, (_, index) => ({
      narration: `第 ${index + 1} 个判断：公开演示说明工具可以帮助生成初稿，但人工确认仍然不可省略。`,
      sourceIds: ["source-demo"],
      evidence: [{ sourceId: "source-demo", claim: "公开演示显示工具可以从脚本生成初稿。" }],
      onScreenText: [`判断 ${index + 1}`, "初稿不等于成片"],
      visualIntent: {
        layout: index % 2 ? "comparison" : "flow",
        description: "对比自动生成初稿和人工确认之间的职责变化。",
        emphasis: ["人工确认"],
        motion: index % 2 ? "compare" : "sequence"
      },
      estimatedDurationSeconds: 6
    }))
  };
}

describe("writeScript", () => {
  it("turns model output into a source-linked, publishable stable timeline", async () => {
    const result = await writeScript(input, {
      isLLMConfigured: true,
      router: new FakeRouter(JSON.stringify(readyDraft()))
    });

    assert.equal(result.timeline.mode, "llm");
    assert.equal(result.timeline.publication.status, "ready");
    assert.equal(result.timeline.beats.length, 30);
    assert.equal(result.timeline.beats[0]?.id, "beat-001");
    assert.equal(result.timeline.beats.at(-1)?.id, "beat-030");
    assert.equal(result.timeline.beats[0]?.evidence[0]?.sourceId, "source-demo");
    assert.equal(result.legacy.json.full_script, result.timeline.fullScript);
  });

  it("blocks rather than disguising an offline fallback as a release-ready script", async () => {
    const result = await writeScript(input, { isLLMConfigured: false });

    assert.equal(result.timeline.mode, "offline");
    assert.equal(result.timeline.publication.status, "blocked");
    assert.match(result.timeline.publication.reasons.join(" "), /不能进入正式配音或渲染/u);
  });

  it("blocks model output that cannot cover the requested duration or cite supplied sources", async () => {
    const malformed = readyDraft();
    malformed.beats = malformed.beats.slice(0, 2);
    malformed.beats[0]!.sourceIds = ["invented-source"];
    malformed.beats[0]!.evidence = [{ sourceId: "invented-source", claim: "不存在的来源" }];
    const result = await writeScript(input, {
      isLLMConfigured: true,
      router: new FakeRouter(JSON.stringify(malformed))
    });

    assert.equal(result.timeline.mode, "llm");
    assert.equal(result.timeline.publication.status, "blocked");
    assert.ok(result.timeline.publication.reasons.some((reason) => reason.includes("节拍数量不足")));
    assert.ok(result.timeline.publication.reasons.some((reason) => reason.includes("缺少可追溯证据")));
  });

  it("continues a valid but prematurely stopped script instead of sending a short draft to production", async () => {
    const shortDraft = readyDraft();
    shortDraft.beats = shortDraft.beats.slice(0, 20);
    shortDraft.beats.forEach((beat) => {
      beat.estimatedDurationSeconds = 6;
    });
    const continuation = {
      beats: Array.from({ length: 12 }, (_, index) => ({
        narration: `补充判断 ${index + 1}：公开演示说明自动生成初稿之后，仍要在素材、事实和镜头三个环节人工确认。`,
        sourceIds: ["source-demo"],
        evidence: [{ sourceId: "source-demo", claim: "公开演示显示工具可以从脚本生成初稿。" }],
        onScreenText: [`补充判断 ${index + 1}`, "三处人工确认"],
        visualIntent: {
          layout: index % 2 ? "checklist" : "flow",
          description: "新增一个人工确认节点，并与自动生成初稿形成清晰流程。",
          emphasis: ["人工确认"],
          motion: index % 2 ? "reveal" : "sequence"
        },
        estimatedDurationSeconds: 5
      }))
    };
    const router = new QueueRouter([JSON.stringify(shortDraft), JSON.stringify(continuation)]);

    const result = await writeScript(input, { isLLMConfigured: true, router });

    assert.equal(result.timeline.publication.status, "ready");
    assert.equal(result.timeline.beats.length, 32);
    assert.equal(result.timeline.estimatedDurationSeconds, 180);
    assert.equal(router.calls.length, 2);
    assert.equal(router.calls[1]?.options.agentName, "NarrativeScriptWriterContinuation");
    assert.equal(router.calls[1]?.options.enableThinking, false);
  });
});
