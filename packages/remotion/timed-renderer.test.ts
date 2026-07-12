import assert from "node:assert/strict";
import test from "node:test";
import { getActiveCaption } from "./components/SubtitleRenderer";
import { getActiveVisualBeat, resolveRenderableVisualBeats } from "./templates/TechExplainerLandscapeTemplate";
import type { TimedVisualBeat } from "./contracts";

const visualBeat: TimedVisualBeat = {
  id: "visual-beat-001",
  narrationBeatId: "beat-001",
  order: 0,
  narration: "这是一条口播。",
  onScreenText: ["这是一条口播"],
  visualIntent: { layout: "data", description: "数据解释", emphasis: ["重点"], motion: "highlight" },
  layout: "data",
  motion: "highlight",
  startSeconds: 0,
  endSeconds: 4,
  transition: "fade"
};

test("uses measured voice timestamps to rebase only the matching visual beat", () => {
  const resolved = resolveRenderableVisualBeats([visualBeat], [{ id: "voice-001", beatId: "beat-001", start: 0.12, end: 4.72 }]);
  assert.deepEqual([resolved[0]?.startSeconds, resolved[0]?.endSeconds], [0.12, 4.72]);
  assert.equal(getActiveVisualBeat(resolved, 4.71)?.id, "visual-beat-001");
  assert.equal(getActiveVisualBeat(resolved, 4.73), undefined);
});

test("selects captions by their canonical production seconds instead of scene duration", () => {
  const captions = [
    { id: "caption-1", beatId: "beat-001", text: "第一句没有被按字数切开。", start: 0.12, end: 1.78 },
    { id: "caption-2", beatId: "beat-001", text: "第二句严格跟随配音时间。", start: 1.78, end: 3.4 }
  ];
  assert.equal(getActiveCaption(captions, 1.2)?.text, "第一句没有被按字数切开。");
  assert.equal(getActiveCaption(captions, 2.2)?.text, "第二句严格跟随配音时间。");
  assert.equal(getActiveCaption(captions, 3.6), undefined);
});
