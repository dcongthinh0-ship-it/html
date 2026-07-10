import { readFile } from "node:fs/promises";
import path from "node:path";
import type { AssetRef } from "@hot-explainer/domain";
import type { AssetRepository } from "@hot-explainer/assets";
import { MediaPythonClient } from "@hot-explainer/media-worker-client";

export interface InspectedAsset {
  assetId: string;
  kind: AssetRef["kind"];
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  textExcerpt?: string;
  mediaProbe?: Record<string, unknown>;
  processing: "read" | "probed" | "metadata-only" | "unavailable";
  note?: string;
}

export interface AssetIntakeReport {
  projectId: string;
  inspectedAt: string;
  assets: InspectedAsset[];
  combinedText: string;
}

export class AssetIntakeService {
  constructor(
    private readonly repository: AssetRepository,
    private readonly repositoryRoot: string,
    private readonly mediaClient = new MediaPythonClient(),
    private readonly maxTextBytes = 256 * 1024
  ) {}

  async inspect(projectId: string, requestedAssetIds?: readonly string[]): Promise<AssetIntakeReport> {
    const assets = await this.repository.list(projectId);
    const requested = requestedAssetIds ? new Set(requestedAssetIds) : null;
    const selected = requested ? assets.filter((asset) => requested.has(asset.assetId)) : assets;
    const inspected = await Promise.all(selected.map((asset) => this.inspectAsset(projectId, asset)));
    return {
      projectId,
      inspectedAt: new Date().toISOString(),
      assets: inspected,
      combinedText: inspected.map((asset) => asset.textExcerpt).filter((text): text is string => Boolean(text)).join("\n\n")
    };
  }

  private async inspectAsset(projectId: string, asset: AssetRef): Promise<InspectedAsset> {
    const base = { assetId: asset.assetId, kind: asset.kind, fileName: asset.fileName, mimeType: asset.mimeType, sizeBytes: asset.sizeBytes };
    if (asset.location.type !== "local") return { ...base, processing: "metadata-only", note: "远程素材保留来源链接，由研究工具读取。" };

    let filePath: string;
    try {
      filePath = this.resolveAssetPath(projectId, asset.location.path);
    } catch (error) {
      return { ...base, processing: "unavailable", note: error instanceof Error ? error.message : String(error) };
    }

    if (asset.kind === "text" || asset.kind === "subtitle" || asset.kind === "transcript" || asset.mimeType?.startsWith("text/")) {
      try {
        const bytes = await readFile(filePath);
        const excerpt = bytes.subarray(0, this.maxTextBytes).toString("utf8").replace(/\u0000/gu, "").trim();
        return { ...base, processing: "read", textExcerpt: excerpt, note: bytes.length > this.maxTextBytes ? "文本过长，当前报告保留前段内容。" : undefined };
      } catch (error) {
        return { ...base, processing: "unavailable", note: error instanceof Error ? error.message : String(error) };
      }
    }

    if (asset.kind === "audio" || asset.kind === "video") {
      try {
        const probe = await this.mediaClient.call<Record<string, unknown>>("probe_audio", { path: filePath });
        return { ...base, processing: "probed", mediaProbe: probe };
      } catch (error) {
        return { ...base, processing: "metadata-only", note: error instanceof Error ? error.message : String(error) };
      }
    }

    return { ...base, processing: "metadata-only" };
  }

  private resolveAssetPath(projectId: string, relativePath: string) {
    if (path.isAbsolute(relativePath)) throw new Error("素材路径必须位于项目资产库内。");
    const projectDirectory = path.resolve(this.repositoryRoot, projectId);
    const resolved = path.resolve(this.repositoryRoot, relativePath);
    const relation = path.relative(projectDirectory, resolved);
    if (!relation || relation === ".." || relation.startsWith(`..${path.sep}`) || path.isAbsolute(relation)) {
      throw new Error("素材路径超出了当前项目范围。");
    }
    return resolved;
  }
}
