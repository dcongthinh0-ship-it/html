import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { narrativeTimelineSchema } from "./schemas/narrative";

const timeline = {
  schemaVersion: "1.0" as const,
  mode: "llm" as const,
  publication: { status: "ready" as const, reasons: [] },
  title: "智能体工具，到底值不值得用？",
  hook: "先别追热度，先看它能不能省下真实工作。",
  targetDurationSeconds: 12,
  estimatedDurationSeconds: 12,
  fullScript: "先别追热度，先看它能不能省下真实工作。我们用一个公开案例，拆开它到底替代了哪一步。",
  beats: [
    {
      id: "beat-001",
      order: 0,
      narration: "先别追热度，先看它能不能省下真实工作。",
      sourceIds: ["source-1"],
      evidence: [{ sourceId: "source-1", claim: "公开案例展示了工作流节省。" }],
      onScreenText: ["热度不等于价值"],
      visualIntent: { layout: "comparison", description: "把热度和真实工作流并列对比。", emphasis: ["真实工作流"], motion: "compare" },
      estimatedDurationSeconds: 6
    },
    {
      id: "beat-002",
      order: 1,
      narration: "我们用一个公开案例，拆开它到底替代了哪一步。",
      sourceIds: ["source-1"],
      evidence: [{ sourceId: "source-1", claim: "案例描述了被替代的步骤。" }],
      onScreenText: ["它替代了哪一步？"],
      visualIntent: { layout: "flow", description: "展示旧流程和新流程的交接。", emphasis: ["步骤"], motion: "sequence" },
      estimatedDurationSeconds: 6
    }
  ]
};

describe("narrativeTimelineSchema", () => {
  it("accepts a traceable, ordered timeline", () => {
    assert.equal(narrativeTimelineSchema.safeParse(timeline).success, true);
  });

  it("rejects evidence that is not declared by the beat", () => {
    const invalid = structuredClone(timeline);
    invalid.beats[1]!.evidence[0]!.sourceId = "unknown-source";
    assert.equal(narrativeTimelineSchema.safeParse(invalid).success, false);
  });

  it("requires offline timelines to remain blocked", () => {
    const invalid = { ...structuredClone(timeline), mode: "offline" };
    assert.equal(narrativeTimelineSchema.safeParse(invalid).success, false);
  });
});
