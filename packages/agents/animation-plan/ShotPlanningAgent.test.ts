import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { planValidatedShots } from "./ShotPlanningAgent";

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
});
