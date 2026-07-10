import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { VoiceRegistry, alignSubtitleSegmentsToAudio, createSentenceTiming, subtitleSegmentsToSrt, validateSubtitleAlignment, type VoiceProvider } from "./index";

const fakeProvider: VoiceProvider = {
  id: "fake",
  isAvailable: async () => true,
  listVoices: async () => [{ id: "voice-a", providerId: "fake", label: "A", locale: "zh-CN" }],
  synthesize: async (request) => ({ providerId: "fake", voiceId: request.voiceId, outputPath: request.outputPath, format: "wav" })
};

describe("voice registry and subtitle alignment", () => {
  it("lists only available voices and keeps preview/final synthesis on the selected provider", async () => {
    const unavailable: VoiceProvider = { ...fakeProvider, id: "off", isAvailable: async () => false };
    const registry = new VoiceRegistry([fakeProvider, unavailable]);
    assert.deepEqual((await registry.listAvailableVoices()).map((voice) => voice.id), ["voice-a"]);
    const result = await registry.synthesize("fake", { text: "你好", voiceId: "voice-a", outputPath: "/tmp/a.wav" });
    assert.equal(result.providerId, "fake");
    await assert.rejects(registry.synthesize("off", { text: "你好", voiceId: "voice-a", outputPath: "/tmp/a.wav" }), /unavailable/u);
  });

  it("creates stable sentence timing and detects alignment problems", () => {
    const segments = createSentenceTiming("第一句话。第二句话。", 8);
    assert.equal(segments.length, 2);
    assert.deepEqual(validateSubtitleAlignment(segments, segments.at(-1)?.end, 8), []);
    const broken = [{ id: "bad", start: 1, end: 0, text: "这是一条明显超过限制的字幕" }];
    assert.deepEqual(validateSubtitleAlignment(broken, 5, 5).map((item) => item.code), ["INVALID_TIME", "TOO_LONG", "DURATION_MISMATCH"]);
  });

  it("rescales subtitles to measured audio duration", () => {
    const planned = createSentenceTiming("第一句。第二句。", 8);
    const aligned = alignSubtitleSegmentsToAudio(planned, 12.5);
    assert.equal(aligned.at(-1)?.end, 12.5);
    assert.deepEqual(validateSubtitleAlignment(aligned, 12.5, 8), []);
    assert.match(subtitleSegmentsToSrt(aligned), /00:00:12,500/u);
  });
});
