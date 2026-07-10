import type { AssetRef } from "@hot-explainer/domain";
import { projectIdSchema, timestampSchema } from "@hot-explainer/domain";
import { z } from "zod";

const portableIdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/u, "ID contains unsupported characters");

export const renderRequestSchema = z
  .object({
    renderId: portableIdSchema,
    projectId: projectIdSchema,
    compositionId: z.string().trim().min(1).max(200),
    entryPoint: z.string().trim().min(1).max(4096),
    propsPath: z.string().trim().min(1).max(4096),
    audioPath: z.string().trim().min(1).max(4096),
    outputPath: z.string().trim().min(1).max(4096),
    expectedDurationSeconds: z.number().positive().finite(),
    outputAssetId: portableIdSchema.optional()
  })
  .strict();

/** Raw executor input; the executor validates and brands identifiers internally. */
export type RenderRequest = z.input<typeof renderRequestSchema>;

export const renderStageSchema = z.enum([
  "validating",
  "rendering",
  "muxing",
  "verifying",
  "completed",
  "failed"
]);

export type RenderStage = z.infer<typeof renderStageSchema>;

export const renderStatusSchema = z.enum([
  "validating",
  "rendering",
  "muxing",
  "verifying",
  "succeeded",
  "failed"
]);

export type RenderStatus = z.infer<typeof renderStatusSchema>;

export const renderProgressEventSchema = z
  .object({
    renderId: portableIdSchema,
    projectId: projectIdSchema,
    stage: renderStageSchema,
    progress: z.number().min(0).max(1),
    timestamp: timestampSchema,
    message: z.string().min(1).max(1000).optional()
  })
  .strict();

export type RenderProgressEvent = z.infer<typeof renderProgressEventSchema>;

export const renderStatusRecordSchema = z
  .object({
    renderId: portableIdSchema,
    projectId: projectIdSchema,
    status: renderStatusSchema,
    progress: z.number().min(0).max(1),
    outputPath: z.string().min(1).max(4096),
    updatedAt: timestampSchema,
    error: z
      .object({
        code: z.string().min(1).max(100),
        message: z.string().min(1).max(2000)
      })
      .strict()
      .optional(),
    durationSeconds: z.number().positive().finite().optional()
  })
  .strict();

export type RenderStatusRecord = z.infer<typeof renderStatusRecordSchema>;

export interface RenderResult {
  renderId: string;
  projectId: string;
  outputAsset: AssetRef;
  expectedDurationSeconds: number;
  durationSeconds: number;
  durationDeltaSeconds: number;
}

export interface RenderExecutor {
  execute(request: RenderRequest): Promise<RenderResult>;
}

export interface RenderStatusStore {
  save(record: RenderStatusRecord): Promise<void>;
}

export type RenderProgressListener = (event: RenderProgressEvent) => void | Promise<void>;
