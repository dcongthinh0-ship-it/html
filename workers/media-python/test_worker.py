import json
import tempfile
import unittest
import wave
from pathlib import Path

from worker import handle


class MediaWorkerTests(unittest.TestCase):
    def test_health(self):
        response = handle({"id": "1", "operation": "health", "payload": {}})
        self.assertTrue(response["ok"])
        self.assertTrue(response["result"]["capabilities"]["normalize_transcript"])

    def test_normalizes_and_sorts_transcript(self):
        response = handle({"id": "2", "operation": "normalize_transcript", "payload": {"segments": [
            {"start": 2, "end": 3, "text": " second   line "},
            {"start": -1, "end": 1, "text": " first line "},
        ]}})
        self.assertEqual(response["result"]["text"], "first line second line")
        self.assertEqual(response["result"]["segments"][0]["start"], 0)

    def test_probes_wave_audio(self):
        with tempfile.TemporaryDirectory() as directory:
            audio_path = Path(directory) / "tone.wav"
            with wave.open(str(audio_path), "wb") as audio:
                audio.setnchannels(1)
                audio.setsampwidth(2)
                audio.setframerate(8000)
                audio.writeframes(b"\x00\x00" * 8000)
            response = handle({"id": "3", "operation": "probe_audio", "payload": {"path": str(audio_path)}})
            self.assertTrue(response["ok"])
            self.assertAlmostEqual(response["result"]["duration_seconds"], 1.0)

    def test_returns_structured_error(self):
        response = handle({"id": "4", "operation": "missing", "payload": {}})
        self.assertFalse(response["ok"])
        self.assertEqual(response["error"]["code"], "ValueError")


if __name__ == "__main__":
    unittest.main()
