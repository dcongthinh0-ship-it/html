import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  assetIdSchema,
  assetRefSchema,
  projectIdSchema,
  type AssetRef
} from "@hot-explainer/domain";
import type { AssetRepository } from "./AssetRepository";

const MANIFEST_VERSION = 1 as const;

interface AssetManifest {
  version: typeof MANIFEST_VERSION;
  assets: AssetRef[];
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

/** Stores project-local content and a validated, atomic JSON metadata manifest. */
export class FileAssetRepository implements AssetRepository {
  private readonly projectLocks = new Map<string, Promise<void>>();

  constructor(private readonly rootDirectory: string) {
    if (!rootDirectory.trim()) {
      throw new TypeError("rootDirectory cannot be empty");
    }
  }

  async save(asset: AssetRef, content?: Uint8Array): Promise<AssetRef> {
    const validated = assetRefSchema.parse(asset);

    return this.withProjectLock(validated.projectId, async () => {
      const manifest = await this.readManifest(validated.projectId);
      if (validated.sha256) {
        const duplicate = manifest.assets.find((candidate) => candidate.sha256 === validated.sha256);
        if (duplicate) {
          return duplicate;
        }
      }

      let contentPath: string | undefined;
      if (content) {
        if (validated.location.type !== "local") {
          throw new TypeError("Binary content can only be saved for a local asset");
        }

        contentPath = this.resolveProjectContentPath(validated.projectId, validated.location.path);
        await mkdir(path.dirname(contentPath), { recursive: true });
        await writeFile(contentPath, content, { flag: "wx" });
      }

      const existingIndex = manifest.assets.findIndex(
        (candidate) => candidate.assetId === validated.assetId
      );
      if (existingIndex === -1) {
        manifest.assets.push(validated);
      } else {
        manifest.assets[existingIndex] = validated;
      }

      try {
        await this.writeManifest(validated.projectId, manifest);
      } catch (error) {
        if (contentPath) {
          await unlink(contentPath).catch(() => undefined);
        }
        throw error;
      }

      return validated;
    });
  }

  async get(projectId: string, assetId: string): Promise<AssetRef | undefined> {
    const safeProjectId = projectIdSchema.parse(projectId);
    const safeAssetId = assetIdSchema.parse(assetId);
    const manifest = await this.readManifest(safeProjectId);
    return manifest.assets.find((asset) => asset.assetId === safeAssetId);
  }

  async list(projectId: string): Promise<AssetRef[]> {
    const safeProjectId = projectIdSchema.parse(projectId);
    const manifest = await this.readManifest(safeProjectId);
    return [...manifest.assets];
  }

  async findBySha256(projectId: string, sha256: string): Promise<AssetRef | undefined> {
    if (!/^[a-f0-9]{64}$/u.test(sha256)) {
      throw new TypeError("sha256 must be a lowercase 64-character digest");
    }

    const assets = await this.list(projectId);
    return assets.find((asset) => asset.sha256 === sha256);
  }

  private projectDirectory(projectId: string): string {
    const safeProjectId = projectIdSchema.parse(projectId);
    return path.resolve(this.rootDirectory, safeProjectId);
  }

  private manifestPath(projectId: string): string {
    return path.join(this.projectDirectory(projectId), "manifest.json");
  }

  private resolveProjectContentPath(projectId: string, relativePath: string): string {
    if (path.isAbsolute(relativePath)) {
      throw new TypeError("Asset content path must be relative to the repository root");
    }

    const projectDirectory = this.projectDirectory(projectId);
    const resolved = path.resolve(this.rootDirectory, relativePath);
    const projectRelativePath = path.relative(projectDirectory, resolved);
    if (
      !projectRelativePath ||
      projectRelativePath === ".." ||
      projectRelativePath.startsWith(`..${path.sep}`) ||
      path.isAbsolute(projectRelativePath)
    ) {
      throw new TypeError("Asset content path must stay inside its project directory");
    }

    return resolved;
  }

  private async readManifest(projectId: string): Promise<AssetManifest> {
    const manifestPath = this.manifestPath(projectId);
    let raw: string;
    try {
      raw = await readFile(manifestPath, "utf8");
    } catch (error) {
      if (isMissingFile(error)) {
        return { version: MANIFEST_VERSION, assets: [] };
      }
      throw error;
    }

    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("version" in parsed) ||
      parsed.version !== MANIFEST_VERSION ||
      !("assets" in parsed) ||
      !Array.isArray(parsed.assets)
    ) {
      throw new TypeError(`Invalid asset manifest: ${manifestPath}`);
    }

    const assets = assetRefSchema.array().parse(parsed.assets);
    if (assets.some((asset) => asset.projectId !== projectId)) {
      throw new TypeError(`Asset manifest contains a different project ID: ${manifestPath}`);
    }

    return { version: MANIFEST_VERSION, assets };
  }

  private async writeManifest(projectId: string, manifest: AssetManifest): Promise<void> {
    const manifestPath = this.manifestPath(projectId);
    await mkdir(path.dirname(manifestPath), { recursive: true });
    const temporaryPath = `${manifestPath}.${randomUUID()}.tmp`;
    const json = `${JSON.stringify(manifest, null, 2)}\n`;

    try {
      await writeFile(temporaryPath, json, { encoding: "utf8", flag: "wx" });
      await rename(temporaryPath, manifestPath);
    } catch (error) {
      await unlink(temporaryPath).catch(() => undefined);
      throw error;
    }
  }

  private async withProjectLock<T>(projectId: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.projectLocks.get(projectId) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => current);
    this.projectLocks.set(projectId, tail);

    await previous;
    try {
      return await operation();
    } finally {
      release();
      if (this.projectLocks.get(projectId) === tail) {
        this.projectLocks.delete(projectId);
      }
    }
  }
}
