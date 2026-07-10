import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MediaPythonClient } from "./index";

describe("MediaPythonClient", () => {
  it("calls health and transcript normalization through the JSON protocol", async () => {
    const client = new MediaPythonClient({ timeoutMs: 10_000 });
    const health = await client.health();
    assert.equal(health.status, "ok");
    const normalized = await client.call<{ text: string; segments: unknown[] }>("normalize_transcript", {
      segments: [{ start: 0, end: 1, text: "  hello   world " }]
    });
    assert.equal(normalized.text, "hello world");
    assert.equal(normalized.segments.length, 1);
  });

  it("falls back gracefully when Python is unavailable", async () => {
    const client = new MediaPythonClient({ pythonCommand: "definitely-not-a-python-command", timeoutMs: 500 });
    const health = await client.health();
    assert.equal(health.status, "unavailable");
  });
});
