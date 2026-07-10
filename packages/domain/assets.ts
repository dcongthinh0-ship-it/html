import { z } from "zod";
import {
  assetIdSchema,
  hasDuplicates,
  jsonObjectSchema,
  projectIdSchema,
  taskNodeIdSchema,
  timestampSchema
} from "./identifiers";

export const ASSET_KINDS = [
  "url",
  "document",
  "image",
  "audio",
  "video",
  "subtitle",
  "transcript",
  "text",
  "archive",
  "other"
] as const;

export const assetKindSchema = z.enum(ASSET_KINDS);
export type AssetKind = z.infer<typeof assetKindSchema>;

const externalAssetLocationSchema = z
  .object({
    type: z.literal("external"),
    url: z.string().url()
  })
  .strict();

const localAssetLocationSchema = z
  .object({
    type: z.literal("local"),
    path: z.string().min(1).max(4096)
  })
  .strict();

const objectStorageAssetLocationSchema = z
  .object({
    type: z.literal("objectStorage"),
    bucket: z.string().min(1).max(255),
    key: z.string().min(1).max(2048),
    provider: z.string().min(1).max(100).optional(),
    region: z.string().min(1).max(100).optional(),
    etag: z.string().min(1).max(512).optional()
  })
  .strict();

export const assetLocationSchema = z.discriminatedUnion("type", [
  externalAssetLocationSchema,
  localAssetLocationSchema,
  objectStorageAssetLocationSchema
]);

export type AssetLocation = z.infer<typeof assetLocationSchema>;

const uploadAssetSourceSchema = z
  .object({
    type: z.literal("upload"),
    originalFileName: z.string().min(1).max(1024).optional(),
    uploadedBy: z.string().min(1).max(256).optional()
  })
  .strict();

const externalAssetSourceSchema = z
  .object({
    type: z.literal("external"),
    url: z.string().url(),
    provider: z.string().min(1).max(100).optional(),
    retrievedAt: timestampSchema.optional()
  })
  .strict();

const generatedAssetSourceSchema = z
  .object({
    type: z.literal("generated"),
    producerType: z.enum(["agent", "tool", "human"]),
    producerId: z.string().min(1).max(256),
    producerVersion: z.string().min(1).max(100).optional(),
    taskNodeId: taskNodeIdSchema.optional(),
    inputAssetIds: z.array(assetIdSchema).optional()
  })
  .strict();

const derivedAssetSourceSchema = z
  .object({
    type: z.literal("derived"),
    parentAssetIds: z.array(assetIdSchema).min(1),
    operation: z.string().min(1).max(256),
    taskNodeId: taskNodeIdSchema.optional()
  })
  .strict();

const manualAssetSourceSchema = z
  .object({
    type: z.literal("manual"),
    createdBy: z.string().min(1).max(256).optional()
  })
  .strict();

/**
 * Asset provenance at the point the asset entered the project. Lineage is
 * explicit for generated and derived assets instead of being hidden in storage metadata.
 */
export const assetSourceSchema = z.discriminatedUnion("type", [
  uploadAssetSourceSchema,
  externalAssetSourceSchema,
  generatedAssetSourceSchema,
  derivedAssetSourceSchema,
  manualAssetSourceSchema
]);

export type AssetSource = z.infer<typeof assetSourceSchema>;
export const assetProvenanceSchema = assetSourceSchema;
export type AssetProvenance = AssetSource;

const mimeTypeSchema = z
  .string()
  .max(255)
  .regex(/^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/iu, "mimeType must be a valid media type");

const sha256Schema = z.string().regex(/^[a-f0-9]{64}$/u, "sha256 must be a lowercase 64-character digest");

export const assetRefSchema = z
  .object({
    assetId: assetIdSchema,
    projectId: projectIdSchema,
    kind: assetKindSchema,
    location: assetLocationSchema,
    source: assetSourceSchema,
    createdAt: timestampSchema,
    fileName: z.string().min(1).max(1024).optional(),
    mimeType: mimeTypeSchema.optional(),
    sizeBytes: z.number().int().nonnegative().safe().optional(),
    sha256: sha256Schema.optional(),
    metadata: jsonObjectSchema.optional()
  })
  .strict()
  .superRefine((asset, context) => {
    if (asset.kind === "url" && asset.location.type !== "external") {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["location"],
        message: "URL assets must use an external location"
      });
    }

    const lineage =
      asset.source.type === "derived"
        ? asset.source.parentAssetIds
        : asset.source.type === "generated"
          ? (asset.source.inputAssetIds ?? [])
          : [];

    if (hasDuplicates(lineage)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["source"],
        message: "Asset lineage cannot contain duplicate asset IDs"
      });
    }

    if (lineage.includes(asset.assetId)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["source"],
        message: "An asset cannot derive from itself"
      });
    }
  });

export type AssetRef = z.infer<typeof assetRefSchema>;
