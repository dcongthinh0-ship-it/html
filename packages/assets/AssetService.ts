import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import {
  assetRefSchema,
  type AssetKind,
  type AssetRef,
  type AssetSource
} from "@hot-explainer/domain";
import type { AssetRepository } from "./AssetRepository";

export const DEFAULT_MAX_ASSET_BYTES = 500 * 1024 * 1024;
export const DEFAULT_ALLOWED_MIME_TYPES = [
  "application/json",
  "application/pdf",
  "application/zip",
  "image/*",
  "audio/*",
  "video/*",
  "text/*"
] as const;

export interface AssetServiceOptions {
  maxBytes?: number;
  allowedMimeTypes?: readonly string[];
}

export interface IngestBufferInput {
  fileName: string;
  mimeType: string;
  kind: AssetKind;
  data: Uint8Array;
  source: AssetSource;
}

function normalizeMimeAllowlist(values: readonly string[]): string[] {
  return values.map((value) => {
    const normalized = value.trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9!#$&^_.+-]*\/(?:\*|[a-z0-9][a-z0-9!#$&^_.+-]*)$/u.test(normalized)) {
      throw new TypeError(`Invalid MIME allowlist entry: ${value}`);
    }
    return normalized;
  });
}

function isMimeAllowed(mimeType: string, allowlist: readonly string[]): boolean {
  return allowlist.some((allowed) => {
    if (allowed.endsWith("/*")) {
      return mimeType.startsWith(allowed.slice(0, -1));
    }
    return mimeType === allowed;
  });
}

export function safeStorageName(fileName: string): string {
  const leafName = fileName.normalize("NFKC").split(/[\\/]/u).at(-1)?.trim() ?? "";
  const sanitized = leafName
    .replace(/^\.+/u, "")
    .replace(/[^\p{L}\p{N}._-]+/gu, "-")
    .replace(/\.{2,}/gu, ".")
    .replace(/-{2,}/gu, "-")
    .replace(/[. -]+$/u, "");
  const shortened = Array.from(sanitized).slice(0, 180).join("");
  return shortened && shortened !== "." && shortened !== ".." ? shortened : "asset";
}

/** Validates intake policy, records provenance, hashes bytes, and deduplicates per project. */
export class AssetService {
  private readonly maxBytes: number;
  private readonly allowedMimeTypes: readonly string[];

  constructor(
    private readonly repository: AssetRepository,
    options: AssetServiceOptions = {}
  ) {
    this.maxBytes = options.maxBytes ?? DEFAULT_MAX_ASSET_BYTES;
    if (!Number.isSafeInteger(this.maxBytes) || this.maxBytes < 0) {
      throw new RangeError("maxBytes must be a non-negative safe integer");
    }
    this.allowedMimeTypes = normalizeMimeAllowlist(
      options.allowedMimeTypes ?? DEFAULT_ALLOWED_MIME_TYPES
    );
  }

  async registerRemote(projectId: string, url: string): Promise<AssetRef> {
    const normalizedUrl = url.trim();
    const parsedUrl = new URL(normalizedUrl);
    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
      throw new TypeError("Remote asset URL must use HTTP or HTTPS");
    }

    const asset = assetRefSchema.parse({
      assetId: `asset-${randomUUID()}`,
      projectId,
      kind: "url",
      location: { type: "external", url: normalizedUrl },
      source: { type: "external", url: normalizedUrl },
      createdAt: new Date().toISOString()
    });

    return this.repository.save(asset);
  }

  async ingestBuffer(projectId: string, input: IngestBufferInput): Promise<AssetRef> {
    if (!(input.data instanceof Uint8Array)) {
      throw new TypeError("data must be a Uint8Array");
    }
    if (!input.fileName.trim()) {
      throw new TypeError("fileName cannot be empty");
    }
    if (input.data.byteLength > this.maxBytes) {
      throw new RangeError(
        `Asset exceeds maxBytes (${input.data.byteLength} > ${this.maxBytes})`
      );
    }

    const mimeType = input.mimeType.trim().toLowerCase();
    if (!isMimeAllowed(mimeType, this.allowedMimeTypes)) {
      throw new TypeError(`MIME type is not allowed: ${input.mimeType}`);
    }

    const sha256 = createHash("sha256").update(input.data).digest("hex");
    const existing = await this.repository.findBySha256(projectId, sha256);
    if (existing) {
      return existing;
    }

    const assetId = `asset-${randomUUID()}`;
    const storageName = `${assetId}-${safeStorageName(input.fileName)}`;
    const source: AssetSource =
      input.source.type === "upload" && input.source.originalFileName === undefined
        ? { ...input.source, originalFileName: input.fileName }
        : input.source;
    const asset = assetRefSchema.parse({
      assetId,
      projectId,
      kind: input.kind,
      location: {
        type: "local",
        path: path.posix.join(projectId, "files", storageName)
      },
      source,
      createdAt: new Date().toISOString(),
      fileName: input.fileName,
      mimeType,
      sizeBytes: input.data.byteLength,
      sha256
    });

    return this.repository.save(asset, input.data);
  }

  get(projectId: string, assetId: string): Promise<AssetRef | undefined> {
    return this.repository.get(projectId, assetId);
  }

  list(projectId: string): Promise<AssetRef[]> {
    return this.repository.list(projectId);
  }
}
