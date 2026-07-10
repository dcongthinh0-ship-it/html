import { z } from "zod";
import {
  assetIdSchema,
  jsonObjectSchema,
  projectIdSchema,
  taskNodeIdSchema,
  taskNodeSchema,
  timestampSchema,
  workflowRunIdSchema
} from "@hot-explainer/domain";
import { workflowDefinitionSchema } from "./definition";

export const WORKFLOW_RUN_STATUSES = ["pending", "running", "paused", "succeeded", "failed", "cancelled"] as const;
export const workflowRunStatusSchema = z.enum(WORKFLOW_RUN_STATUSES);
export type WorkflowRunStatus = z.infer<typeof workflowRunStatusSchema>;

export const workflowSnapshotSchema = z
  .object({
    schemaVersion: z.literal("1"),
    workflowRunId: workflowRunIdSchema,
    projectId: projectIdSchema,
    definition: workflowDefinitionSchema,
    status: workflowRunStatusSchema,
    nodes: z.array(taskNodeSchema),
    lockedNodeIds: z.array(taskNodeIdSchema).default([]),
    pauseRequested: z.boolean().default(false),
    cancelRequested: z.boolean().default(false),
    revision: z.number().int().nonnegative().default(0),
    createdAt: timestampSchema,
    updatedAt: timestampSchema
  })
  .strict();

export type WorkflowSnapshot = z.output<typeof workflowSnapshotSchema>;

export const idempotentOutputSchema = z
  .object({
    projectId: projectIdSchema,
    idempotencyKey: z.string().min(1).max(512),
    output: jsonObjectSchema,
    outputAssetIds: z.array(assetIdSchema).default([]),
    createdAt: timestampSchema
  })
  .strict();

export type IdempotentOutput = z.output<typeof idempotentOutputSchema>;
