#!/usr/bin/env python3
import json
import glob
import html
import os
import re
import subprocess
import sys
import tempfile


def main():
    if len(sys.argv) < 2:
        raise SystemExit("video_id required")

    video_id = sys.argv[1]

    segments = fetch_with_youtube_transcript_api(video_id)
    if not segments:
        segments = fetch_with_ytdlp(video_id)

    print(json.dumps({"language": "auto", "segments": segments}, ensure_ascii=False))


def fetch_with_youtube_transcript_api(video_id):
    try:
        from youtube_transcript_api import YouTubeTranscriptApi

        languages = ["en", "en-US", "en-GB", "zh-Hans", "zh-CN"]
        transcript = YouTubeTranscriptApi.get_transcript(video_id, languages=languages)
        return [
            {
                "start": float(item.get("start", 0)),
                "end": float(item.get("start", 0)) + float(item.get("duration", 0)),
                "text": item.get("text", "").replace("\n", " ").strip(),
            }
            for item in transcript
        ]
    except Exception:
        return []


def fetch_with_ytdlp(video_id):
    binary = os.environ.get("YT_DLP_BIN", "yt-dlp")
    url = f"https://www.youtube.com/watch?v={video_id}"
    with tempfile.TemporaryDirectory() as tmp:
        output = os.path.join(tmp, "%(id)s.%(ext)s")
        command = [
            binary,
            url,
            "--skip-download",
            "--write-subs",
            "--write-auto-subs",
            "--sub-langs",
            "en,en-US,en-GB",
            "--sub-format",
            "vtt",
            "-o",
            output,
            "--no-warnings",
        ]
        completed = subprocess.run(command, capture_output=True, text=True)
        if completed.returncode != 0:
            raise SystemExit(completed.stderr.strip() or "yt-dlp subtitle extraction failed")

        files = glob.glob(os.path.join(tmp, "*.vtt"))
        if not files:
            raise SystemExit("No subtitles found for this video")

        return parse_vtt(files[0])


def parse_vtt(path):
    content = open(path, "r", encoding="utf-8", errors="ignore").read()
    blocks = re.split(r"\n\s*\n", content)
    segments = []
    last_text = ""
    for block in blocks:
        lines = [line.strip() for line in block.splitlines() if line.strip()]
        timing = next((line for line in lines if "-->" in line), None)
        if not timing:
            continue
        text_lines = [line for line in lines[lines.index(timing) + 1 :] if not line.startswith("<")]
        text = clean_vtt_text(" ".join(text_lines))
        if not text or text == last_text:
            continue
        start_raw, end_raw = [part.strip().split(" ")[0] for part in timing.split("-->")[:2]]
        segments.append({"start": parse_time(start_raw), "end": parse_time(end_raw), "text": text})
        last_text = text
    return segments


def clean_vtt_text(text):
    text = html.unescape(text)
    text = re.sub(r"<[^>]+>", "", text)
    text = re.sub(r"\[[^\]]+\]", "", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def parse_time(value):
    parts = value.replace(",", ".").split(":")
    if len(parts) == 3:
        hours, minutes, seconds = parts
    else:
        hours, minutes, seconds = "0", parts[0], parts[1]
    return int(hours) * 3600 + int(minutes) * 60 + float(seconds)


if __name__ == "__main__":
    main()
