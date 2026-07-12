import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  TimelineVoiceDirector,
  VoiceRegistry,
  alignSubtitleSegmentsToAudio,
  createEdgeTtsArguments,
  retryTransientEdgeTtsFailure,
  createSentenceTiming,
  splitChineseSemanticCaptions,
  subtitleSegmentsToSrt,
  validateSubtitleAlignment,
  type VoiceProvider
} from "./index";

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

  it("only uses punctuation boundaries when splitting Chinese captions", () => {
    const captions = splitChineseSemanticCaptions("这个功能非常重要，但是它需要认真验证，最后再决定是否发布。", 12);
    assert.deepEqual(captions, ["这个功能非常重要，", "但是它需要认真验证，", "最后再决定是否发布。"]);
    assert.deepEqual(splitChineseSemanticCaptions("没有标点但不能从术语中间被切开的一长段中文内容", 12), ["没有标点但不能从术语中间被切开的一长段中文内容"]);
  });

  it("measures each narrated beat and emits one canonical caption timeline", async () => {
    const generatedRequests: Array<{ voiceId: string; speed?: number; pitch?: string; volume?: string }> = [];
    const neuralProvider: VoiceProvider = {
      id: "edge-tts",
      isAvailable: async () => true,
      listVoices: async () => [{ id: "zh-CN-XiaoxiaoNeural", providerId: "edge-tts", label: "晓晓", locale: "zh-CN" }],
      synthesize: async (request) => {
        generatedRequests.push({ voiceId: request.voiceId, speed: request.speed, pitch: request.pitch, volume: request.volume });
        return { providerId: "edge-tts", voiceId: request.voiceId, outputPath: request.outputPath, format: "mp3" };
      }
    };
    const concatCalls: Array<{ inputs: readonly string[]; output: string }> = [];
    const outputDirectory = await mkdtemp(path.join(tmpdir(), "voice-timeline-test-"));
    try {
      const director = new TimelineVoiceDirector({
        registry: new VoiceRegistry([neuralProvider]),
        probeAudioDuration: async (audioPath) => audioPath.includes("beat-001") ? 1.25 : 2.75,
        concatenateAudio: async (inputs, output) => { concatCalls.push({ inputs, output }); }
      });
      const result = await director.direct({
        beats: [
          { id: "beat-001", spokenText: "先看结论，但是要验证。" },
          { id: "beat-002", spokenText: "第二个事实支持这个判断。" }
        ],
        voice: { provider: "edge-tts", voiceId: "zh-CN-XiaoxiaoNeural", speed: 1.1, style: "professional", pitch: "+2Hz", volume: "+5%" },
        outputDirectory,
        maxCaptionChars: 12
      });

      assert.deepEqual(result.timedBeats.map((beat) => [beat.id, beat.start, beat.end, beat.startSeconds, beat.endSeconds]), [
        ["beat-001", 0, 1.25, 0, 1.25],
        ["beat-002", 1.25, 4, 1.25, 4]
      ]);
      assert.equal(result.totalDurationSeconds, 4);
      assert.equal(result.captions.at(-1)?.end, 4);
      assert.ok(result.captions.every((caption) => caption.start >= 0 && caption.end > caption.start));
      assert.deepEqual(generatedRequests, [
        { voiceId: "zh-CN-XiaoxiaoNeural", speed: 1.1, pitch: "+2Hz", volume: "+5%" },
        { voiceId: "zh-CN-XiaoxiaoNeural", speed: 1.1, pitch: "+2Hz", volume: "+5%" }
      ]);
      assert.equal(concatCalls.length, 1);
      assert.equal(result.combinedAudioPath, path.join(outputDirectory, "voice.mp3"));
    } finally {
      await rm(outputDirectory, { recursive: true, force: true });
    }
  });

  it("blocks macOS say unless a development fallback is explicitly enabled", async () => {
    const macProvider: VoiceProvider = {
      ...fakeProvider,
      id: "macos-say",
      developmentFallbackOnly: true,
      listVoices: async () => [{ id: "Tingting", providerId: "macos-say", label: "婷婷", locale: "zh-CN" }]
    };
    const registry = new VoiceRegistry([macProvider]);
    await assert.rejects(
      registry.synthesize("macos-say", { text: "开发试听", voiceId: "Tingting", outputPath: "/tmp/fallback.aiff" }),
      /explicit development fallback/u
    );
    const result = await registry.synthesize(
      "macos-say",
      { text: "开发试听", voiceId: "Tingting", outputPath: "/tmp/fallback.aiff" },
      { allowDevelopmentFallback: true }
    );
    assert.equal(result.providerId, "fake");
  });

  it("passes neural voice controls and an already-configured proxy to Edge TTS", () => {
    const args = createEdgeTtsArguments(
      { text: "自然语音", voiceId: "zh-CN-XiaoxiaoNeural", outputPath: "/tmp/voice.mp3", speed: 1.1, pitch: "+2Hz", volume: "+4%" },
      "http://127.0.0.1:7890"
    );
    assert.deepEqual(args, [
      "--voice", "zh-CN-XiaoxiaoNeural",
      "--rate", "+10%",
      "--pitch", "+2Hz",
      "--volume", "+4%",
      "--text", "自然语音",
      "--write-media", "/tmp/voice.mp3",
      "--proxy", "http://127.0.0.1:7890"
    ]);
  });

  it("retries transient neural voice failures without weakening the release provider policy", async () => {
    const attempts: number[] = [];
    const waits: number[] = [];
    await retryTransientEdgeTtsFailure(
      async (attempt) => {
        attempts.push(attempt);
        if (attempt < 3) throw new Error("temporary network fault");
      },
      { delay: async (milliseconds) => { waits.push(milliseconds); } }
    );

    assert.deepEqual(attempts, [1, 2, 3]);
    assert.deepEqual(waits, [400, 800]);
  });
});
