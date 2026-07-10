import path from "node:path";
import { NextResponse } from "next/server";
import { AssetService, FileAssetRepository } from "@hot-explainer/assets";
import type { AssetKind } from "@hot-explainer/domain";
import { FileProjectStore, ProjectPaths } from "@hot-explainer/storage";

export const runtime = "nodejs";

const MAX_UPLOAD_BYTES = 500 * 1024 * 1024;

function createAssetService() {
  const paths = new ProjectPaths();
  return new AssetService(new FileAssetRepository(path.join(paths.storageDir, "asset-library")), {
    maxBytes: MAX_UPLOAD_BYTES
  });
}

function assetKind(file: File, mime: string): AssetKind {
  const extension = path.extname(file.name).toLowerCase();
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("image/")) return "image";
  if (extension === ".srt" || extension === ".vtt") return "subtitle";
  if (extension === ".zip") return "archive";
  if (mime === "application/pdf") return "document";
  if (mime.startsWith("text/") || [".md", ".txt", ".json"].includes(extension)) return "text";
  return "other";
}

function normalizedMimeType(file: File) {
  if (file.type.trim()) return file.type.toLowerCase();
  const extension = path.extname(file.name).toLowerCase();
  return {
    ".md": "text/markdown",
    ".txt": "text/plain",
    ".srt": "text/plain",
    ".vtt": "text/vtt",
    ".json": "application/json",
    ".zip": "application/zip",
    ".pdf": "application/pdf",
    ".mp4": "video/mp4",
    ".mov": "video/quicktime",
    ".webm": "video/webm",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".m4a": "audio/mp4",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp"
  }[extension] ?? "application/octet-stream";
}

export async function GET(_: Request, { params }: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await params;
    await new FileProjectStore().getProject(projectId);
    const assets = await createAssetService().list(projectId);
    return NextResponse.json({ assets });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "无法读取素材。" }, { status: 404 });
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await params;
    const store = new FileProjectStore();
    await store.getProject(projectId);

    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: "请选择一个有效的素材文件。" }, { status: 400 });
    }

    const data = new Uint8Array(await file.arrayBuffer());
    const mimeType = normalizedMimeType(file);
    const asset = await createAssetService().ingestBuffer(projectId, {
      fileName: file.name,
      mimeType,
      kind: assetKind(file, mimeType),
      data,
      source: { type: "upload" }
    });

    await store.updateRequest(projectId, (current) => ({
      ...current,
      source_asset_ids: Array.from(new Set([...(current.source_asset_ids ?? []), asset.assetId]))
    }));

    return NextResponse.json({ asset }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "素材上传失败。";
    const status = /project|项目|ENOENT/iu.test(message) ? 404 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
