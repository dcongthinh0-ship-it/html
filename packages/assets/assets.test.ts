import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { AssetService, FileAssetRepository } from "./index";

async function fixture(): Promise<{
  root: string;
  service: AssetService;
  cleanup: () => Promise<void>;
}> {
  const root = await mkdtemp(path.join(tmpdir(), "hot-explainer-assets-"));
  return {
    root,
    service: new AssetService(new FileAssetRepository(root)),
    cleanup: () => rm(root, { recursive: true, force: true })
  };
}

describe("AssetService", () => {
  it("registers a remote asset and persists it in the project manifest", async () => {
    const { root, service, cleanup } = await fixture();
    try {
      const asset = await service.registerRemote("project-remote", "https://example.com/video/1");

      assert.equal(asset.kind, "url");
      assert.deepEqual(asset.location, {
        type: "external",
        url: "https://example.com/video/1"
      });
      assert.deepEqual(asset.source, {
        type: "external",
        url: "https://example.com/video/1"
      });
      assert.deepEqual(await service.get("project-remote", asset.assetId), asset);
      assert.equal((await service.list("project-remote")).length, 1);

      const manifest = JSON.parse(
        await readFile(path.join(root, "project-remote", "manifest.json"), "utf8")
      ) as { version: number; assets: unknown[] };
      assert.equal(manifest.version, 1);
      assert.equal(manifest.assets.length, 1);
    } finally {
      await cleanup();
    }
  });

  it("deduplicates equal buffers by SHA-256 and uses a safe storage name", async () => {
    const { root, service, cleanup } = await fixture();
    try {
      const data = Buffer.from("same content", "utf8");
      const first = await service.ingestBuffer("project-dedupe", {
        fileName: "../../unsafe source.txt",
        mimeType: "text/plain",
        kind: "text",
        data,
        source: { type: "upload" }
      });
      const second = await service.ingestBuffer("project-dedupe", {
        fileName: "renamed.txt",
        mimeType: "text/plain",
        kind: "text",
        data,
        source: { type: "manual" }
      });

      assert.equal(second.assetId, first.assetId);
      assert.equal(first.sha256, createHash("sha256").update(data).digest("hex"));
      assert.equal((await service.list("project-dedupe")).length, 1);
      assert.equal(first.location.type, "local");
      if (first.location.type === "local") {
        assert.match(first.location.path, /^project-dedupe\/files\/asset-[\w-]+-unsafe-source\.txt$/u);
        assert.equal(first.location.path.includes(".."), false);
        await access(path.join(root, first.location.path));
      }
    } finally {
      await cleanup();
    }
  });

  it("rejects assets over the size limit and MIME types outside the allowlist", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "hot-explainer-assets-policy-"));
    const service = new AssetService(new FileAssetRepository(root), {
      maxBytes: 3,
      allowedMimeTypes: ["text/plain"]
    });

    try {
      await assert.rejects(
        service.ingestBuffer("project-policy", {
          fileName: "large.txt",
          mimeType: "text/plain",
          kind: "text",
          data: Buffer.from("four"),
          source: { type: "upload" }
        }),
        /exceeds maxBytes/u
      );
      await assert.rejects(
        service.ingestBuffer("project-policy", {
          fileName: "image.png",
          mimeType: "image/png",
          kind: "image",
          data: Buffer.from([1, 2, 3]),
          source: { type: "upload" }
        }),
        /MIME type is not allowed/u
      );
      assert.deepEqual(await service.list("project-policy"), []);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
