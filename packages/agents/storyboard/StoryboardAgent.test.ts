import assert from "node:assert/strict";
import test from "node:test";
import { buildTimedVisualBeats, generateStoryboard } from "./StoryboardAgent";

test("generates one 3–8 second visual beat for every narration beat", () => {
  const result = generateStoryboard({
    timeline: {
      title: "测试选题",
      beats: [
        { id: "beat-001", order: 0, narration: "先用一个问题说明这次要解决什么。", onScreenText: ["先问一个问题"], visualIntent: { layout: "title", description: "开场提问", emphasis: ["问题"], motion: "reveal" }, estimatedDurationSeconds: 3.4 },
        { id: "beat-002", order: 1, narration: "再用来源信息解释这个判断为什么成立。", onScreenText: ["来源证据", "已核验素材"], visualIntent: { layout: "source-card", description: "展示来源", emphasis: ["已核验"], motion: "highlight" }, estimatedDurationSeconds: 4.2 },
        { id: "beat-003", order: 2, narration: "最后把两个选择放在一起比较。", onScreenText: ["两个选择", "成本", "效果"], visualIntent: { layout: "comparison", description: "比较差异", emphasis: ["成本", "效果"], motion: "compare" }, estimatedDurationSeconds: 4.8 }
      ]
    }
  });

  assert.equal(result.json.timedVisualBeats.length, 3);
  assert.deepEqual(result.json.timedVisualBeats.map((beat) => beat.narrationBeatId), ["beat-001", "beat-002", "beat-003"]);
  assert.deepEqual(result.json.timedVisualBeats.map((beat) => beat.layout), ["title", "source-card", "comparison"]);
  assert.deepEqual(result.json.timedVisualBeats.map((beat) => [beat.startSeconds, beat.endSeconds]), [[0, 3.4], [3.4, 7.6], [7.6, 12.4]]);
  assert.ok(result.json.timedVisualBeats.every((beat) => beat.endSeconds - beat.startSeconds >= 3 && beat.endSeconds - beat.startSeconds <= 8));
  assert.equal(result.json.scenes[1]?.narration_beat_id, "beat-002");
});

test("uses supplied real start/end timing and rejects an out-of-range script estimate", () => {
  const timed = buildTimedVisualBeats([
    { id: "beat-001", narration: "这是一条有真实配音时间的短句。", onScreenText: ["真实时间"], visualIntent: "来源卡", start: 1.25, end: 5.5 }
  ]);
  assert.deepEqual([timed[0]?.startSeconds, timed[0]?.endSeconds], [1.25, 5.5]);

  assert.throws(
    () => buildTimedVisualBeats([{ id: "too-long", narration: "超过节拍上限的内容。", onScreenText: ["过长"], estimatedDurationSeconds: 9 }]),
    /3–8 seconds/
  );
});

test("turns a long measured static card into one progressive reveal", () => {
  const timed = buildTimedVisualBeats([
    {
      id: "beat-long",
      narration: "真实配音比脚本预估多一点时间，但画面不能在这里停住不动。",
      onScreenText: ["继续推进"],
      visualIntent: { layout: "conclusion", description: "结论卡", emphasis: ["推进"], motion: "none" },
      start: 0,
      end: 6.4
    }
  ]);

  assert.equal(timed[0]?.motion, "reveal");
});
