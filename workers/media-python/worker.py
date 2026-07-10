#!/usr/bin/env python3
"""Small JSON-in/JSON-out media worker; optional dependencies are capability-gated."""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
import wave
from pathlib import Path
from typing import Any


def health() -> dict[str, Any]:
    try:
        import faster_whisper  # type: ignore  # noqa: F401
        asr_available = True
    except ImportError:
        asr_available = False
    return {
        "status": "ok",
        "python": sys.version.split()[0],
        "capabilities": {
            "normalize_transcript": True,
            "probe_audio": True,
            "asr_transcribe": asr_available,
        },
    }


def normalize_transcript(payload: dict[str, Any]) -> dict[str, Any]:
    raw_segments = payload.get("segments")
    if not isinstance(raw_segments, list):
        raise ValueError("payload.segments must be a list")
    segments: list[dict[str, Any]] = []
    for index, raw in enumerate(raw_segments):
        if not isinstance(raw, dict):
            raise ValueError(f"segments[{index}] must be an object")
        text = " ".join(str(raw.get("text", "")).split())
        if not text:
            continue
        start = max(0.0, float(raw.get("start", 0)))
        end = max(start, float(raw.get("end", start)))
        segments.append({"start": round(start, 3), "end": round(end, 3), "text": text})
    segments.sort(key=lambda item: (item["start"], item["end"]))
    return {
        "segments": segments,
        "duration_seconds": max((item["end"] for item in segments), default=0),
        "text": " ".join(item["text"] for item in segments),
    }


def probe_audio(payload: dict[str, Any]) -> dict[str, Any]:
    file_path = Path(str(payload.get("path", ""))).expanduser()
    if not file_path.is_file():
        raise ValueError("audio file does not exist")

    if file_path.suffix.lower() == ".wav":
        with wave.open(str(file_path), "rb") as audio:
            frames = audio.getnframes()
            sample_rate = audio.getframerate()
            return {
                "provider": "python-wave",
                "duration_seconds": frames / sample_rate if sample_rate else 0,
                "sample_rate": sample_rate,
                "channels": audio.getnchannels(),
                "format": "wav",
            }

    ffprobe = shutil.which("ffprobe")
    if not ffprobe:
        return {"provider": "none", "available": False, "reason": "ffprobe is unavailable"}
    completed = subprocess.run(
        [ffprobe, "-v", "error", "-show_entries", "format=duration:stream=codec_name,sample_rate,channels", "-of", "json", str(file_path)],
        check=True,
        capture_output=True,
        text=True,
        timeout=20,
    )
    parsed = json.loads(completed.stdout)
    return {"provider": "ffprobe", "available": True, **parsed}


def asr_transcribe(payload: dict[str, Any]) -> dict[str, Any]:
    try:
        from faster_whisper import WhisperModel  # type: ignore
    except ImportError:
        return {"available": False, "segments": [], "reason": "faster-whisper is not installed"}
    file_path = Path(str(payload.get("path", ""))).expanduser()
    if not file_path.is_file():
        raise ValueError("audio file does not exist")
    model_name = str(payload.get("model", "small"))
    model = WhisperModel(model_name, device=str(payload.get("device", "cpu")), compute_type=str(payload.get("compute_type", "int8")))
    segments, info = model.transcribe(str(file_path), language=payload.get("language"))
    normalized = normalize_transcript({"segments": [{"start": item.start, "end": item.end, "text": item.text} for item in segments]})
    return {"available": True, "language": info.language, **normalized}


OPERATIONS = {
    "health": lambda _payload: health(),
    "normalize_transcript": normalize_transcript,
    "probe_audio": probe_audio,
    "asr_transcribe": asr_transcribe,
}


def handle(request: dict[str, Any]) -> dict[str, Any]:
    request_id = str(request.get("id", ""))
    operation = str(request.get("operation", ""))
    payload = request.get("payload", {})
    try:
        if operation not in OPERATIONS:
            raise ValueError(f"unsupported operation: {operation}")
        if not isinstance(payload, dict):
            raise ValueError("payload must be an object")
        return {"id": request_id, "ok": True, "result": OPERATIONS[operation](payload)}
    except Exception as error:  # worker boundary intentionally normalizes every exception
        return {"id": request_id, "ok": False, "error": {"code": type(error).__name__, "message": str(error)}}


def main() -> int:
    try:
        request = json.loads(sys.stdin.read())
        if not isinstance(request, dict):
            raise ValueError("request must be an object")
        print(json.dumps(handle(request), ensure_ascii=False))
        return 0
    except Exception as error:
        print(json.dumps({"id": "", "ok": False, "error": {"code": type(error).__name__, "message": str(error)}}, ensure_ascii=False))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
