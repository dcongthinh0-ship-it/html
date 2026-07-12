import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { scoreProject } from "./QualityAgent";

function createReleaseFixture() {
  const beats = Array.from({ length: 40 }, (_, index) => ({
    id: `beat-${String(index + 1).padStart(3, "0")}`,
    order: index,
    narration: `第 ${index + 1} 个可追溯判断，解释一个与中文创作者有关的具体选择。`,
    sourceIds: ["source-1"],
    evidence: [{ sourceId: "source-1", claim: "公开来源中的可复述事实。" }],
    onScreenText: [`判断 ${index + 1}`],
    visualIntent: { layout: "comparison", description: "展示本句的具体比较。", emphasis: ["具体选择"], motion: "compare" },
    estimatedDurationSeconds: 7.5
  }));
  const timedBeats = beats.map((beat, index) => ({
    ...beat,
    startSeconds: index * 7.5,
    endSeconds: (index + 1) * 7.5
  }));
  return {
    files: {
      "research/sources.json": { sources: [{ id: "source-1", url: "https://example.com/source" }] },
      "script/script.json": { title: "可发布脚本", full_script: beats.map((beat) => beat.narration).join(""), chapters: [] },
      "script/narrative-timeline.json": {
        mode: "llm",
        publication: { status: "ready", reasons: [] },
        targetDurationSeconds: 300,
        estimatedDurationSeconds: 300,
        beats
      },
      "voice/timed-narrative.json": { totalDurationSeconds: 300, timedBeats },
      "subtitles/subtitles.json": { segments: timedBeats.map((beat, index) => ({ id: beat.id, text: `判断 ${index + 1} 的选择`, start: beat.startSeconds, end: beat.endSeconds })) },
      "storyboard/storyboard.json": { scenes: timedBeats },
      "animation/remotion-props.json": { timedVisualBeats: timedBeats, captions: timedBeats.map((beat) => ({ id: beat.id, text: beat.narration, startSeconds: beat.startSeconds, endSeconds: beat.endSeconds })) },
      "animation/visual-qa.json": { passed: true, warnings: [] },
      "render/render-status.json": { ready: true, props_ready: true, audio_ready: true, ffmpeg_ready: true, durationSeconds: 300 }
    }
  };
}

describe("release quality gate", () => {
  it("blocks a render that is playable but has no canonical production timeline", () => {
    const result = scoreProject({
      files: {
        "research/sources.json": { sources: [{ url: "https://example.com/source" }] },
        "script/script.json": { title: "短脚本", full_script: "一句话就结束。", chapters: [] },
        "storyboard/storyboard.json": { scenes: [{ on_screen_text: ["静态卡片"] }] },
        "subtitles/subtitles.json": { segments: [{ text: "一句话就结束。" }] },
        "render/render-status.json": { ready: true, props_ready: true, audio_ready: true, ffmpeg_ready: true }
      }
    });

    assert.equal(result.release_ready, false);
    assert.ok(result.problems.some((problem) => problem.includes("统一叙事时间轴")));
  });

  it("approves only a source-backed, timed, visually covered production timeline", () => {
    const result = scoreProject(createReleaseFixture());

    assert.equal(result.release_ready, true);
    assert.deepEqual(result.problems, []);
  });

  it("blocks a timeline whose audio duration misses the requested duration", () => {
    const fixture = createReleaseFixture();
    (fixture.files["voice/timed-narrative.json"] as { totalDurationSeconds: number }).totalDurationSeconds = 220;

    const result = scoreProject(fixture);

    assert.equal(result.release_ready, false);
    assert.ok(result.problems.some((problem) => problem.includes("目标时长")));
  });

  it("blocks a stale rendered file even when its old status says it is ready", () => {
    const fixture = createReleaseFixture();
    (fixture.files["render/render-status.json"] as { durationSeconds: number }).durationSeconds = 77.884;

    const result = scoreProject(fixture);

    assert.equal(result.release_ready, false);
    assert.ok(result.problems.some((problem) => problem.includes("旧成片")));
  });
});
