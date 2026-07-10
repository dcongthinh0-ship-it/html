import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assetRefSchema, evidenceRefSchema } from "./index";

const createdAt = "2026-07-10T08:00:00Z";

describe("AssetRef", () => {
  it("accepts an uploaded local media asset", () => {
    const asset = assetRefSchema.parse({
      assetId: "asset-video-1",
      projectId: "project-1",
      kind: "video",
      location: { type: "local", path: "projects/project-1/uploads/source.mp4" },
      source: { type: "upload", originalFileName: "source.mp4", uploadedBy: "user-1" },
      createdAt,
      fileName: "source.mp4",
      mimeType: "video/mp4",
      sizeBytes: 1024,
      sha256: "a".repeat(64),
      metadata: { width: 1920, height: 1080, tags: ["source"] }
    });

    assert.equal(asset.kind, "video");
    assert.equal(asset.location.type, "local");
  });

  it("accepts external URLs and generated object-storage assets", () => {
    assert.equal(
      assetRefSchema.safeParse({
        assetId: "asset-url-1",
        projectId: "project-1",
        kind: "url",
        location: { type: "external", url: "https://example.com/watch?v=1" },
        source: { type: "external", url: "https://example.com/watch?v=1" },
        createdAt
      }).success,
      true
    );

    assert.equal(
      assetRefSchema.safeParse({
        assetId: "asset-transcript-1",
        projectId: "project-1",
        kind: "transcript",
        location: {
          type: "objectStorage",
          provider: "s3",
          bucket: "studio-assets",
          key: "project-1/transcript.json"
        },
        source: {
          type: "generated",
          producerType: "tool",
          producerId: "transcript-extractor",
          taskNodeId: "task-transcribe",
          inputAssetIds: ["asset-video-1"]
        },
        createdAt,
        mimeType: "application/json"
      }).success,
      true
    );
  });

  it("rejects malformed integrity metadata", () => {
    const result = assetRefSchema.safeParse({
      assetId: "asset-video-1",
      projectId: "project-1",
      kind: "video",
      location: { type: "local", path: "source.mp4" },
      source: { type: "upload" },
      createdAt,
      sizeBytes: -1,
      sha256: "not-a-digest"
    });

    assert.equal(result.success, false);
  });

  it("requires URL assets to point at an external location", () => {
    const result = assetRefSchema.safeParse({
      assetId: "asset-url-1",
      projectId: "project-1",
      kind: "url",
      location: { type: "local", path: "url.txt" },
      source: { type: "manual" },
      createdAt
    });

    assert.equal(result.success, false);
  });

  it("rejects self-referential and duplicate lineage", () => {
    const base = {
      assetId: "asset-derived-1",
      projectId: "project-1",
      kind: "video",
      location: { type: "local", path: "derived.mp4" },
      createdAt
    } as const;

    assert.equal(
      assetRefSchema.safeParse({
        ...base,
        source: { type: "derived", operation: "render", parentAssetIds: ["asset-derived-1"] }
      }).success,
      false
    );

    assert.equal(
      assetRefSchema.safeParse({
        ...base,
        source: { type: "derived", operation: "concat", parentAssetIds: ["asset-a", "asset-a"] }
      }).success,
      false
    );
  });
});

describe("EvidenceRef", () => {
  it("accepts a timestamped citation", () => {
    const evidence = evidenceRefSchema.parse({
      evidenceId: "evidence-1",
      projectId: "project-1",
      sourceAssetId: "asset-video-1",
      locator: { type: "timeRange", startMs: 1_000, endMs: 5_000 },
      createdAt,
      claim: "The product launched in July.",
      excerpt: "We launched the product in July.",
      confidence: 0.9
    });

    assert.equal(evidence.verdict, "unverified");
  });

  it("rejects inverted evidence ranges and confidence outside 0..1", () => {
    assert.equal(
      evidenceRefSchema.safeParse({
        evidenceId: "evidence-1",
        projectId: "project-1",
        sourceAssetId: "asset-video-1",
        locator: { type: "timeRange", startMs: 5_000, endMs: 1_000 },
        createdAt
      }).success,
      false
    );

    assert.equal(
      evidenceRefSchema.safeParse({
        evidenceId: "evidence-1",
        projectId: "project-1",
        sourceAssetId: "asset-video-1",
        locator: { type: "asset" },
        createdAt,
        confidence: 1.1
      }).success,
      false
    );
  });
});
