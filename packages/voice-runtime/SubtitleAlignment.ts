export interface SubtitleSegment {
  id: string;
  start: number;
  end: number;
  text: string;
}

export interface AlignmentIssue {
  code: "EMPTY" | "OVERLAP" | "TOO_LONG" | "INVALID_TIME" | "DURATION_MISMATCH";
  segmentId?: string;
  message: string;
}

/**
 * Break Chinese captions only at sentence or clause boundaries. We deliberately
 * leave a very long unpunctuated clause intact instead of slicing through a
 * word/term just to meet a character count.
 */
export function splitChineseSemanticCaptions(text: string, maxChars = 22): string[] {
  const limit = Math.max(12, Math.min(32, Math.floor(maxChars)));
  const sentences = text
    .split(/(?<=[。！？!?])/u)
    .map((item) => item.trim())
    .filter(Boolean);

  return sentences.flatMap((sentence) => splitSentenceAtClauseBoundaries(sentence, limit));
}

export function createSentenceTiming(text: string, maxChars = 22, charactersPerSecond = 5.5): SubtitleSegment[] {
  const chunks = text
    .split(/\n+/u)
    .flatMap((line) => splitChineseSemanticCaptions(line, maxChars));
  let cursor = 0;
  return chunks.map((chunk, index) => {
    const duration = Math.max(1.2, chunk.length / charactersPerSecond);
    const segment = { id: `subtitle-${index + 1}`, start: Number(cursor.toFixed(3)), end: Number((cursor + duration).toFixed(3)), text: chunk };
    cursor += duration;
    return segment;
  });
}

function splitSentenceAtClauseBoundaries(sentence: string, limit: number): string[] {
  if (sentence.length <= limit) return [sentence];
  const clauses = sentence.split(/(?<=[，、；：,;:])/u).filter(Boolean);
  if (clauses.length < 2) return [sentence];

  const chunks: string[] = [];
  let current = "";
  for (const clause of clauses) {
    const candidate = `${current}${clause}`;
    if (current && candidate.length > limit) {
      chunks.push(current.trim());
      current = clause;
    } else {
      current = candidate;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

export function validateSubtitleAlignment(segments: readonly SubtitleSegment[], audioDurationSeconds?: number, maxChars = 22): AlignmentIssue[] {
  const issues: AlignmentIssue[] = [];
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];
    if (!segment.text.trim()) issues.push({ code: "EMPTY", segmentId: segment.id, message: "字幕内容为空" });
    if (segment.start < 0 || segment.end <= segment.start) issues.push({ code: "INVALID_TIME", segmentId: segment.id, message: "字幕时间无效" });
    if (segment.text.length > maxChars) issues.push({ code: "TOO_LONG", segmentId: segment.id, message: `字幕超过 ${maxChars} 字` });
    if (index > 0 && segment.start < segments[index - 1].end) issues.push({ code: "OVERLAP", segmentId: segment.id, message: "字幕时间重叠" });
  }
  if (audioDurationSeconds !== undefined && segments.length) {
    const delta = Math.abs(segments[segments.length - 1].end - audioDurationSeconds);
    if (delta > Math.max(1, audioDurationSeconds * 0.03)) issues.push({ code: "DURATION_MISMATCH", message: "字幕时长与配音不一致" });
  }
  return issues;
}

export function alignSubtitleSegmentsToAudio(segments: readonly SubtitleSegment[], audioDurationSeconds: number): SubtitleSegment[] {
  if (!Number.isFinite(audioDurationSeconds) || audioDurationSeconds <= 0) throw new RangeError("audioDurationSeconds must be positive");
  if (!segments.length) return [];
  const plannedDuration = segments[segments.length - 1].end;
  if (plannedDuration <= 0) throw new RangeError("Subtitle plan duration must be positive");
  const scale = audioDurationSeconds / plannedDuration;
  return segments.map((segment, index) => ({
    ...segment,
    start: Number((segment.start * scale).toFixed(3)),
    end: Number((index === segments.length - 1 ? audioDurationSeconds : segment.end * scale).toFixed(3))
  }));
}

export function subtitleSegmentsToSrt(segments: readonly SubtitleSegment[]) {
  return segments.map((segment, index) => `${index + 1}\n${formatTimestamp(segment.start, ",")} --> ${formatTimestamp(segment.end, ",")}\n${segment.text}\n`).join("\n");
}

export function subtitleSegmentsToVtt(segments: readonly SubtitleSegment[]) {
  return `WEBVTT\n\n${segments.map((segment) => `${formatTimestamp(segment.start, ".")} --> ${formatTimestamp(segment.end, ".")}\n${segment.text}\n`).join("\n")}`;
}

function formatTimestamp(seconds: number, separator: "," | ".") {
  const milliseconds = Math.floor((seconds % 1) * 1000).toString().padStart(3, "0");
  const total = Math.floor(seconds);
  const s = (total % 60).toString().padStart(2, "0");
  const m = (Math.floor(total / 60) % 60).toString().padStart(2, "0");
  const h = Math.floor(total / 3600).toString().padStart(2, "0");
  return `${h}:${m}:${s}${separator}${milliseconds}`;
}
