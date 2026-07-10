import { spawn } from "node:child_process";
import path from "node:path";
import type { CandidateSource } from "@hot-explainer/shared";
import type { TranscriptResult } from "../shared/SourceTypes";

export class YouTubeTranscriptProvider {
  async fetch(candidate: CandidateSource): Promise<TranscriptResult> {
    const videoId = parseYouTubeVideoId(candidate.url);
    if (!videoId) {
      return unavailable(candidate, "not_youtube_url");
    }

    try {
      const result = await runPythonTranscript(videoId);
      return {
        source_id: candidate.id,
        platform: "youtube",
        language: result.language,
        segments: result.segments,
        summary: summarizeTranscript(result.segments),
        important_quotes: pickQuotes(result.segments),
        provider: "youtube-transcript-api"
      };
    } catch (error) {
      return unavailable(candidate, error instanceof Error ? error.message : String(error));
    }
  }
}

function parseYouTubeVideoId(url: string) {
  const direct = url.match(/[?&]v=([^&]+)/)?.[1];
  if (direct) return direct;
  return url.match(/youtu\.be\/([^?]+)/)?.[1];
}

function runPythonTranscript(videoId: string): Promise<{ language: string; segments: Array<{ start: number; end: number; text: string }> }> {
  const script = path.resolve(process.cwd(), "scripts/python/fetch_youtube_transcript.py");
  const python = process.env.PYTHON_BIN || "python3";

  return new Promise((resolve, reject) => {
    const child = spawn(python, [script, videoId], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += String(chunk)));
    child.stderr.on("data", (chunk) => (stderr += String(chunk)));
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(stderr.trim() || `transcript process exited with ${code}`));
        return;
      }
      try {
        resolve(JSON.parse(stdout));
      } catch (error) {
        reject(error);
      }
    });
  });
}

function summarizeTranscript(segments: Array<{ text: string }>) {
  const text = segments.map((segment) => segment.text).join(" ");
  if (!text) return "该视频没有可用字幕，后续可接入音频转写。";
  return text.slice(0, 600);
}

function pickQuotes(segments: Array<{ text: string }>) {
  return segments
    .map((segment) => segment.text.trim())
    .filter((text) => text.length >= 40)
    .slice(0, 6);
}

function unavailable(candidate: CandidateSource, reason: string): TranscriptResult {
  return {
    source_id: candidate.id,
    platform: candidate.platform,
    language: "unknown",
    segments: [],
    summary: "未获取到完整字幕。可以继续接入平台字幕 API、yt-dlp 字幕导出或音频 ASR 转写。",
    important_quotes: [],
    provider: "youtube-transcript-api",
    unavailable_reason: reason
  };
}
