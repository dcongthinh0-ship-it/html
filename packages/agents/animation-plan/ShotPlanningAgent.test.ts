import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { planValidatedShots, validateTimedVisualBeats } from "./ShotPlanningAgent";
import { generateStoryboard } from "../storyboard/StoryboardAgent";

describe("planValidatedShots", () => {
  it("splits long storyboard scenes into registered, QA-checked shots", () => {
    const result = planValidatedShots({
      video: { duration_seconds: 30 },
      scenes: [{ scene_id: "one", start_time: 0, end_time: 30, voiceover: "这是一段解释。", scene_layout: "flowchart", on_screen_text: ["工作流", "发现", "研究", "成片"] }]
    });
    assert.equal(result.shotPlan.shots.length, 3);
    assert.equal(result.shotPlan.shots[0].sceneId, "process");
    assert.equal(result.qa.passed, true);
  });

  it("keeps narration-beat coverage when consuming canonical visual beats", () => {
    const storyboard = generateStoryboard({
      timeline: {
        beats: [
          { id: "beat-001", narration: "先说清楚判断标准。", onScreenText: ["判断标准"], visualIntent: { layout: "title", description: "开场", emphasis: [], motion: "reveal" }, estimatedDurationSeconds: 3 },
          { id: "beat-002", narration: "再展示不同选择的差异。", onScreenText: ["方案差异", "成本", "效果"], visualIntent: { layout: "comparison", description: "对比", emphasis: ["成本", "效果"], motion: "compare" }, estimatedDurationSeconds: 4 }
        ]
      }
    }).json;
    const result = planValidatedShots(storyboard);

    assert.equal(result.timelineQa.pass, true);
    assert.deepEqual(result.beatPlan.beats.map((beat) => beat.beatId), ["beat-001", "beat-002"]);
    assert.deepEqual(result.shotPlan.shots.map((shot) => shot.beatId), ["beat-001", "beat-002"]);
  });

  it("fails visual QA when a narration beat has no visual coverage", () => {
    const report = validateTimedVisualBeats([
      {
        id: "visual-beat-001",
        narrationBeatId: "beat-001",
        layout: "data",
        motion: "highlight",
        startSeconds: 0,
        endSeconds: 4
      }
    ], { requireShortBeats: true, expectedNarrationBeatIds: ["beat-001", "beat-002"] });
    assert.equal(report.pass, false);
    assert.ok(report.issues.some((issue) => issue.code === "missing_beat_coverage" && issue.beatId === "beat-002"));
  });
});
