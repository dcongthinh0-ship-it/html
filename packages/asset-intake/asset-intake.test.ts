import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { AssetService, FileAssetRepository } from "@hot-explainer/assets";
import { AssetIntakeService } from "./index";

describe("AssetIntakeService", () => {
  it("reads selected text assets and keeps projects isolated", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "asset-intake-"));
    const repository = new FileAssetRepository(root);
    const assets = new AssetService(repository);
    try {
      const textAsset = await assets.ingestBuffer("中文项目-1", {
        fileName: "notes.txt", mimeType: "text/plain", kind: "text", data: Buffer.from("用户上传的核心观点"), source: { type: "upload" }
      });
      await assets.ingestBuffer("other-project", {
        fileName: "other.txt", mimeType: "text/plain", kind: "text", data: Buffer.from("其他项目"), source: { type: "upload" }
      });
      const report = await new AssetIntakeService(repository, root).inspect("中文项目-1", [textAsset.assetId]);
      assert.equal(report.assets.length, 1);
      assert.equal(report.assets[0].processing, "read");
      assert.equal(report.combinedText, "用户上传的核心观点");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
