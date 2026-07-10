import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import type { CandidateSource } from "@hot-explainer/shared";
import type { TranscriptResult, TranscriptSegment } from "../shared/SourceTypes";

export class YtDlpTranscriptProvider {
  constructor(private binary = process.env.YT_DLP_BIN || "yt-dlp") {}

  async fetch(candidate: CandidateSource): Promise<TranscriptResult> {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "hot-explainer-subs-"));
    try {
      const segments = await extractSubtitles(this.binary, candidate.url, tempDir);
      if (!segments.length) return unavailable(candidate, "no_subtitles_found");
      return {
        source_id: candidate.id,
        platform: candidate.platform,
        language: "auto",
        segments,
        summary: summarizeTranscript(segments),
        important_quotes: pickQuotes(segments),
        provider: "yt-dlp-subtitles"
      };
    } catch (error) {
      return unavailable(candidate, error instanceof Error ? error.message : String(error));
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  }
}

async function extractSubtitles(binary: string, url: string, tempDir: string) {
  const output = path.join(tempDir, "%(id)s.%(ext)s");
  const languageAttempts = process.env.SUBTITLE_LANGS ? [process.env.SUBTITLE_LANGS] : ["en,en-US,en-GB", "zh-Hans,zh"];
  let lastError: unknown = null;

  for (const languages of languageAttempts) {
    const args = [
      url,
      "--skip-download",
      "--write-subs",
      "--write-auto-subs",
      "--sub-langs",
      languages,
      "--sub-format",
      "vtt/srv3/best",
      "--no-warnings",
      "-o",
      output
    ];
    if (process.env.COOKIES_FILE) {
      args.splice(1, 0, "--cookies", process.env.COOKIES_FILE);
    }

    try {
      await run(binary, args);
      const segments = await readFirstSubtitle(tempDir);
      if (segments.length) return segments;
    } catch (error) {
      lastError = error;
      const segments = await readFirstSubtitle(tempDir);
      if (segments.length) return segments;
    }
  }

  if (lastError instanceof Error) throw lastError;
  return [];
}

async function readFirstSubtitle(tempDir: string) {
  const files = await fs.readdir(tempDir);
  const subtitleFile = files.find((file) => file.endsWith(".vtt")) || files.find((file) => file.includes(".vtt"));
  if (!subtitleFile) return [];
  const content = await fs.readFile(path.join(tempDir, subtitleFile), "utf8");
  return parseVtt(content);
}

function run(binary: string, args: string[]) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(binary, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk) => (stderr += String(chunk)));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(stderr.trim() || `${binary} exited with ${code}`));
        return;
      }
      resolve();
    });
  });
}

function parseVtt(content: string): TranscriptSegment[] {
  const blocks = content.replace(/\r/g, "").split("\n\n");
  const segments: TranscriptSegment[] = [];
  for (const block of blocks) {
    const lines = block.split("\n").filter(Boolean);
    const timeLineIndex = lines.findIndex((line) => line.includes("-->"));
    if (timeLineIndex === -1) continue;
    const [startRaw, endRaw] = lines[timeLineIndex].split("-->").map((part) => part.trim());
    const text = lines
      .slice(timeLineIndex + 1)
      .join(" ")
      .replace(/<[^>]+>/g, "")
      .replace(/\[[^\]]+\]/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ")
      .trim();
    if (!text) continue;
    const previous = segments.at(-1);
    if (previous?.text === text) continue;
    segments.push({
      start: parseTimestamp(startRaw),
      end: parseTimestamp(endRaw),
      text
    });
  }
  return segments;
}

function parseTimestamp(value: string) {
  const clean = value.split(" ")[0];
  const parts = clean.split(":");
  const seconds = Number(parts.pop()?.replace(",", ".") ?? 0);
  const minutes = Number(parts.pop() ?? 0);
  const hours = Number(parts.pop() ?? 0);
  return hours * 3600 + minutes * 60 + seconds;
}

function summarizeTranscript(segments: Array<{ text: string }>) {
  const text = segments.map((segment) => segment.text).join(" ");
  if (!text) return "该素材没有可用字幕，后续可接入本地 ASR。";
  return text.slice(0, 600);
}

function pickQuotes(segments: Array<{ text: string }>) {
  return segments
    .map((segment) => segment.text.trim())
    .filter((text) => text.length >= 30)
    .slice(0, 6);
}

function unavailable(candidate: CandidateSource, reason: string): TranscriptResult {
  return {
    source_id: candidate.id,
    platform: candidate.platform,
    language: "unknown",
    segments: [],
    summary: "未获取到平台字幕。可尝试配置 cookies，或在后续接入本地 ASR 从音频转写。",
    important_quotes: [],
    provider: "yt-dlp-subtitles",
    unavailable_reason: reason
  };
}
