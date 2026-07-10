import type { AssetRef } from "@hot-explainer/domain";

/** Persistence boundary for asset metadata and optional local content. */
export interface AssetRepository {
  save(asset: AssetRef, content?: Uint8Array): Promise<AssetRef>;
  get(projectId: string, assetId: string): Promise<AssetRef | undefined>;
  list(projectId: string): Promise<AssetRef[]>;
  findBySha256(projectId: string, sha256: string): Promise<AssetRef | undefined>;
}
