export type VoiceProviderChoice = "edge-tts" | "macos-say";
export type VoiceDeliveryStyle = "neutral" | "professional" | "warm" | "energetic" | "calm";

export interface VoicePlanSettings {
  voice?: {
    provider?: VoiceProviderChoice;
    voice?: string;
    speed?: string;
    style?: VoiceDeliveryStyle;
    pitch?: string;
    volume?: string;
    development_fallback?: boolean;
  };
  subtitle_style?: { max_chars?: number };
}

export interface ResolvedVoiceConfiguration {
  provider: VoiceProviderChoice;
  voice: string;
  speed: string;
  style: VoiceDeliveryStyle;
  pitch: string;
  volume: string;
  development_fallback: boolean;
}

/**
 * Production defaults are intentionally neural. The macOS voice is available
 * only if a caller explicitly marks this request as a local development fallback.
 */
export function resolveVoiceConfiguration(settings?: VoicePlanSettings): ResolvedVoiceConfiguration {
  const input = settings?.voice;
  const provider = input?.provider ?? "edge-tts";
  const developmentFallback = input?.development_fallback === true;
  if (provider === "macos-say" && !developmentFallback) {
    throw new Error("macOS say can only be used with development_fallback: true");
  }
  return {
    provider,
    voice: input?.voice?.trim() || (provider === "edge-tts" ? "zh-CN-XiaoxiaoNeural" : "Tingting"),
    speed: normalizeSpeed(input?.speed),
    style: input?.style ?? "professional",
    pitch: input?.pitch ?? "+0Hz",
    volume: input?.volume ?? "+0%",
    development_fallback: developmentFallback
  };
}

/**
 * A pre-synthesis plan retained for backwards compatibility with older
 * workflow callers. Its estimates are only planning aids; TimelineVoiceDirector
 * replaces them with measured beat timing before a release render.
 */
export function generateVoicePlan(script: { full_script?: string }, settings?: VoicePlanSettings) {
  const text = script.full_script?.trim() ?? "";
  const maxChars = settings?.subtitle_style?.max_chars ?? 22;
  const configuration = resolveVoiceConfiguration(settings);
  const sentences = splitChineseSemanticCaptions(text, maxChars);
  let cursor = 0;
  const timing = sentences.map((sentence, index) => {
    const duration = Math.max(1.2, sentence.length * 0.18);
    const segment = {
      id: `sent_${String(index + 1).padStart(3, "0")}`,
      start: Number(cursor.toFixed(3)),
      end: Number((cursor + duration).toFixed(3)),
      text: sentence
    };
    cursor += duration;
    return segment;
  });
  const srt = timing.map((item, index) => `${index + 1}\n${formatTime(item.start)} --> ${formatTime(item.end)}\n${item.text}\n`).join("\n");
  const vtt = `WEBVTT\n\n${timing.map((item) => `${formatVttTime(item.start)} --> ${formatVttTime(item.end)}\n${item.text}\n`).join("\n")}`;
  const audioFile = configuration.provider === "edge-tts" ? "voice/voice.mp3" : "voice/voice.aiff";
  return {
    ttsInput: text,
    timing: { ...configuration, sentences: timing, estimated: true },
    subtitles: { language: "zh-CN", segments: timing, estimated: true },
    srt,
    vtt,
    localTts: {
      provider: configuration.provider,
      voice: configuration.voice,
      style: configuration.style,
      speed: configuration.speed,
      pitch: configuration.pitch,
      volume: configuration.volume,
      development_fallback: configuration.development_fallback,
      audio_file: audioFile
    }
  };
}

/** Never slices a Chinese clause at an arbitrary character boundary. */
export function splitChineseSemanticCaptions(text: string, maxChars = 22) {
  const limit = Math.max(12, Math.min(32, Math.floor(maxChars)));
  return text
    .split(/(?<=[。！？!?])|\n+/u)
    .map((sentence) => sentence.trim())
    .filter(Boolean)
    .flatMap((sentence) => splitSentenceAtClauses(sentence, limit));
}

function splitSentenceAtClauses(sentence: string, limit: number) {
  if (sentence.length <= limit) return [sentence];
  const clauses = sentence.split(/(?<=[，、；：,;:])/u).filter(Boolean);
  if (clauses.length < 2) return [sentence];
  const chunks: string[] = [];
  let current = "";
  for (const clause of clauses) {
    if (current && `${current}${clause}`.length > limit) {
      chunks.push(current.trim());
      current = clause;
    } else {
      current += clause;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

function normalizeSpeed(speed?: string) {
  const parsed = Number(speed ?? "1.05");
  return Number.isFinite(parsed) && parsed > 0 ? String(parsed) : "1.05";
}

function formatTime(seconds: number) {
  const ms = Math.floor((seconds % 1) * 1000).toString().padStart(3, "0");
  const total = Math.floor(seconds);
  const s = (total % 60).toString().padStart(2, "0");
  const m = (Math.floor(total / 60) % 60).toString().padStart(2, "0");
  const h = Math.floor(total / 3600).toString().padStart(2, "0");
  return `${h}:${m}:${s},${ms}`;
}

function formatVttTime(seconds: number) {
  return formatTime(seconds).replace(",", ".");
}
