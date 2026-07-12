import { execFile } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { splitChineseSemanticCaptions, type SubtitleSegment } from "./SubtitleAlignment";
import type { VoiceConfiguration, VoiceSynthesisResult } from "./VoiceProvider";
import { VoiceRegistry } from "./VoiceRegistry";

const execFileAsync = promisify(execFile);

/**
 * Minimal structural contract for a narrative beat. `spokenText` is preferred;
 * the aliases make this director interoperable while the shared NarrativeBeat
 * contract is introduced by the script stage.
 */
export interface NarrationBeatForVoice {
  id: string;
  spokenText?: string;
  spoken_text?: string;
  spokenCopy?: string;
  narration?: string;
  text?: string;
}

/** All timeline values are seconds, rounded to milliseconds. */
export interface TimedNarrationBeat {
  id: string;
  /** Compatibility alias for visual beat contracts. */
  beatId: string;
  text: string;
  start: number;
  end: number;
  /** Compatibility aliases for existing visual pipeline contracts. */
  startSeconds: number;
  endSeconds: number;
  durationSeconds: number;
  audioPath: string;
  format: VoiceSynthesisResult["format"];
}

export interface TimedCaption extends SubtitleSegment {
  beatId: string;
  startSeconds: number;
  endSeconds: number;
}

export interface VoiceTimelineRequest {
  beats: readonly NarrationBeatForVoice[];
  voice: VoiceConfiguration;
  outputDirectory: string;
  /** Defaults to 22 and only breaks Chinese captions at punctuation boundaries. */
  maxCaptionChars?: number;
  /** Concatenates generated beat files into one final track. Defaults to true. */
  concatenate?: boolean;
  /** Allows the workflow to choose its canonical final audio path. */
  combinedOutputPath?: string;
}

export interface VoiceTimelineResult {
  voice: VoiceConfiguration;
  timedBeats: TimedNarrationBeat[];
  captions: TimedCaption[];
  totalDurationSeconds: number;
  audioFiles: string[];
  /** Present when concatenation was requested; for one beat it is that beat's file. */
  combinedAudioPath?: string;
}

export type AudioDurationProbe = (audioPath: string) => Promise<number>;
export type AudioConcatenator = (audioPaths: readonly string[], outputPath: string) => Promise<void>;

export interface TimelineVoiceDirectorOptions {
  registry: VoiceRegistry;
  probeAudioDuration?: AudioDurationProbe;
  concatenateAudio?: AudioConcatenator;
}

/**
 * Produces the canonical, measured audio timeline for an ordered narration.
 * Timing is never estimated after this point: each beat's ffprobe duration
 * controls the authoritative beat and caption boundaries.
 */
export class TimelineVoiceDirector {
  private readonly registry: VoiceRegistry;
  private readonly probeAudioDuration: AudioDurationProbe;
  private readonly concatenateAudio: AudioConcatenator;

  constructor(options: TimelineVoiceDirectorOptions) {
    this.registry = options.registry;
    this.probeAudioDuration = options.probeAudioDuration ?? probeAudioDurationWithFfprobe;
    this.concatenateAudio = options.concatenateAudio ?? concatenateAudioWithFfmpeg;
  }

  async direct(request: VoiceTimelineRequest): Promise<VoiceTimelineResult> {
    if (!request.beats.length) throw new RangeError("At least one narration beat is required for voice synthesis");
    if (!request.outputDirectory.trim()) throw new RangeError("outputDirectory is required for voice synthesis");
    validateVoiceConfiguration(request.voice);

    const maxCaptionChars = request.maxCaptionChars ?? 22;
    const extension = extensionForProvider(request.voice.provider);
    await mkdir(request.outputDirectory, { recursive: true });

    const timedBeats: TimedNarrationBeat[] = [];
    let cursor = 0;
    for (const [index, beat] of request.beats.entries()) {
      if (!beat.id.trim()) throw new RangeError(`Narration beat at position ${index} has no id`);
      const text = narrationText(beat);
      const outputPath = path.join(request.outputDirectory, `beat-${String(index + 1).padStart(3, "0")}.${extension}`);
      const result = await this.registry.synthesize(
        request.voice.provider,
        {
          text,
          voiceId: request.voice.voiceId,
          outputPath,
          speed: request.voice.speed,
          style: request.voice.style,
          pitch: request.voice.pitch,
          volume: request.voice.volume
        },
        { allowDevelopmentFallback: request.voice.developmentFallback === true }
      );
      const durationSeconds = roundSeconds(await this.probeAudioDuration(result.outputPath));
      if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
        throw new Error(`Unable to measure a positive audio duration for narration beat: ${beat.id}`);
      }
      const start = roundSeconds(cursor);
      const end = roundSeconds(cursor + durationSeconds);
      timedBeats.push({
        id: beat.id,
        beatId: beat.id,
        text,
        start,
        end,
        startSeconds: start,
        endSeconds: end,
        durationSeconds,
        audioPath: result.outputPath,
        format: result.format
      });
      cursor = end;
    }

    const captions = timedBeats.flatMap((beat) => createTimedCaptions(beat, maxCaptionChars));
    const audioFiles = timedBeats.map((beat) => beat.audioPath);
    const concatenate = request.concatenate ?? true;
    let combinedAudioPath: string | undefined;
    if (concatenate) {
      combinedAudioPath = audioFiles.length === 1
        ? audioFiles[0]
        : request.combinedOutputPath ?? path.join(request.outputDirectory, `voice.${extension}`);
      if (audioFiles.length > 1) await this.concatenateAudio(audioFiles, combinedAudioPath);
    }

    return {
      voice: { ...request.voice },
      timedBeats,
      captions,
      totalDurationSeconds: roundSeconds(cursor),
      audioFiles,
      ...(combinedAudioPath ? { combinedAudioPath } : {})
    };
  }
}

/** Read an exact duration without depending on the media worker's network API. */
export async function probeAudioDurationWithFfprobe(audioPath: string): Promise<number> {
  const { stdout } = await execFileAsync(
    "ffprobe",
    ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", audioPath],
    { timeout: 30_000 }
  );
  const duration = Number.parseFloat(stdout.trim());
  if (!Number.isFinite(duration) || duration <= 0) throw new Error(`ffprobe returned no positive duration for ${audioPath}`);
  return duration;
}

/** Concatenate media without re-synthesizing or altering the measured beat files. */
export async function concatenateAudioWithFfmpeg(audioPaths: readonly string[], outputPath: string): Promise<void> {
  if (audioPaths.length < 2) return;
  await mkdir(path.dirname(outputPath), { recursive: true });
  const manifestPath = path.join(path.dirname(outputPath), `.voice-concat-${Date.now()}.txt`);
  const manifest = audioPaths.map((audioPath) => `file '${audioPath.replace(/'/gu, "'\\''")}'`).join("\n");
  await writeFile(manifestPath, `${manifest}\n`, "utf8");
  try {
    await execFileAsync(
      "ffmpeg",
      ["-y", "-f", "concat", "-safe", "0", "-i", manifestPath, "-c", "copy", outputPath],
      { timeout: 120_000 }
    );
  } finally {
    await rm(manifestPath, { force: true });
  }
}

function narrationText(beat: NarrationBeatForVoice) {
  const text = beat.spokenText ?? beat.spoken_text ?? beat.spokenCopy ?? beat.narration ?? beat.text;
  if (!text?.trim()) throw new RangeError(`Narration beat ${beat.id} has no spoken text`);
  return text.trim();
}

function createTimedCaptions(beat: TimedNarrationBeat, maxCaptionChars: number): TimedCaption[] {
  const chunks = splitChineseSemanticCaptions(beat.text, maxCaptionChars);
  const totalWeight = chunks.reduce((sum, chunk) => sum + meaningfulCharacterCount(chunk), 0);
  let cursor = beat.start;
  return chunks.map((text, index) => {
    const isLast = index === chunks.length - 1;
    const duration = isLast
      ? beat.end - cursor
      : (beat.durationSeconds * meaningfulCharacterCount(text)) / Math.max(totalWeight, 1);
    const start = roundSeconds(cursor);
    const end = roundSeconds(isLast ? beat.end : cursor + duration);
    cursor = end;
    return {
      id: `${beat.id}-caption-${String(index + 1).padStart(2, "0")}`,
      beatId: beat.id,
      start,
      end,
      startSeconds: start,
      endSeconds: end,
      text
    };
  });
}

function meaningfulCharacterCount(text: string) {
  return Math.max(1, text.replace(/[\s，、；：。！？!?，,;:]/gu, "").length);
}

function extensionForProvider(provider: VoiceConfiguration["provider"]): VoiceSynthesisResult["format"] {
  return provider === "edge-tts" ? "mp3" : "aiff";
}

function validateVoiceConfiguration(config: VoiceConfiguration) {
  if (!config.voiceId.trim()) throw new RangeError("voiceId is required");
  if (!Number.isFinite(config.speed) || config.speed <= 0) throw new RangeError("Voice speed must be a positive number");
  if (config.provider === "macos-say" && config.developmentFallback !== true) {
    throw new Error("macOS say is a development fallback and must be explicitly enabled");
  }
}

function roundSeconds(value: number) {
  return Number(value.toFixed(3));
}
