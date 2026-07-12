import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { generateVoicePlan, resolveVoiceConfiguration, splitChineseSemanticCaptions } from "./VoiceAgent";

describe("voice plan defaults", () => {
  it("defaults release plans to Edge Neural and retains the selected configuration", () => {
    const plan = generateVoicePlan(
      { full_script: "这是一段用于试听和最终成片的文案。" },
      { voice: { voice: "zh-CN-YunxiNeural", speed: "1.15", style: "calm", pitch: "-2Hz", volume: "+3%" } }
    );
    assert.equal(plan.timing.provider, "edge-tts");
    assert.equal(plan.timing.voice, "zh-CN-YunxiNeural");
    assert.equal(plan.localTts.provider, "edge-tts");
    assert.equal(plan.localTts.style, "calm");
    assert.equal(plan.localTts.audio_file, "voice/voice.mp3");
  });

  it("requires an intentional opt-in before selecting the development fallback", () => {
    assert.throws(() => resolveVoiceConfiguration({ voice: { provider: "macos-say", voice: "Tingting" } }), /development_fallback/u);
    assert.equal(
      resolveVoiceConfiguration({ voice: { provider: "macos-say", voice: "Tingting", development_fallback: true } }).provider,
      "macos-say"
    );
  });

  it("does not split a long unpunctuated phrase in the middle", () => {
    assert.deepEqual(splitChineseSemanticCaptions("这是一个没有标点并且不能随意截断术语的长句子", 12), ["这是一个没有标点并且不能随意截断术语的长句子"]);
  });
});
