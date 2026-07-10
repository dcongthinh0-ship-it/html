export function generateVoicePlan(
  script: { full_script?: string },
  settings?: { voice?: { provider?: "macos-say" | "edge-tts"; voice?: string; speed?: string }; subtitle_style?: { max_chars?: number } }
) {
  const text = script.full_script ?? "";
  const maxChars = settings?.subtitle_style?.max_chars ?? 22;
  const voice = settings?.voice?.voice || "Tingting";
  const sentences = text
    .split(/[。！？\n]+/)
    .flatMap((item) => splitSubtitleText(item.trim(), maxChars))
    .filter(Boolean);
  let cursor = 0;
  const timing = sentences.map((sentence, index) => {
    const duration = Math.max(2.4, sentence.length * 0.18);
    const segment = {
      id: `sent_${String(index + 1).padStart(3, "0")}`,
      start: Number(cursor.toFixed(2)),
      end: Number((cursor + duration).toFixed(2)),
      text: sentence
    };
    cursor += duration;
    return segment;
  });
  const srt = timing.map((item, index) => `${index + 1}\n${formatTime(item.start)} --> ${formatTime(item.end)}\n${item.text}\n`).join("\n");
  const vtt = `WEBVTT\n\n${timing.map((item) => `${formatVttTime(item.start)} --> ${formatVttTime(item.end)}\n${item.text}\n`).join("\n")}`;
  return {
    ttsInput: text,
    timing: { provider: settings?.voice?.provider ?? "macos-say", voice, speed: settings?.voice?.speed ?? "1.0", pitch: "0", sentences: timing },
    subtitles: { language: "zh-CN", segments: timing },
    srt,
    vtt,
    localTts: {
      provider: "macos-say",
      voice,
      audio_file: "voice/voice.aiff",
      fallback_provider: "edge-tts"
    }
  };
}

function splitSubtitleText(text: string, maxChars: number) {
  const limit = Math.max(12, Math.min(32, maxChars));
  if (text.length <= limit) return [text];
  const chunks: string[] = [];
  let current = "";
  for (const part of text.split(/([，、：；])/)) {
    if (!part) continue;
    if ((current + part).length > limit && current) {
      chunks.push(current.replace(/[，、：；]$/u, ""));
      current = part.replace(/^[，、：；]/u, "");
    } else {
      current += part;
    }
  }
  if (current) chunks.push(current.replace(/[，、：；]$/u, ""));
  return chunks.flatMap((chunk) => {
    if (chunk.length <= limit + 2) return [chunk];
    const pieces: string[] = [];
    for (let index = 0; index < chunk.length; index += limit) {
      pieces.push(chunk.slice(index, index + limit));
    }
    return pieces;
  });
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
