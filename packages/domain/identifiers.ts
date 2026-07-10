import { z } from "zod";

const identifierPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/u;
const projectIdentifierPattern = /^[\p{L}\p{N}][\p{L}\p{N}._:-]*$/u;

function identifierSchema<TBrand extends string>(brand: TBrand) {
  return z
    .string()
    .min(1, `${brand} cannot be empty`)
    .max(128, `${brand} cannot exceed 128 characters`)
    .regex(identifierPattern, `${brand} contains unsupported characters`)
    .brand<TBrand>();
}

/** Opaque identifiers shared by every domain boundary. */
/** Project IDs keep compatibility with existing creator projects whose slugs contain CJK letters. */
export const projectIdSchema = z
  .string()
  .min(1, "ProjectId cannot be empty")
  .max(128, "ProjectId cannot exceed 128 characters")
  .regex(projectIdentifierPattern, "ProjectId contains unsupported characters")
  .brand<"ProjectId">();
export const assetIdSchema = identifierSchema("AssetId");
export const evidenceIdSchema = identifierSchema("EvidenceId");
export const taskNodeIdSchema = identifierSchema("TaskNodeId");
export const taskAttemptIdSchema = identifierSchema("TaskAttemptId");
export const checkpointIdSchema = identifierSchema("CheckpointId");
export const workflowRunIdSchema = identifierSchema("WorkflowRunId");

export type ProjectId = z.infer<typeof projectIdSchema>;
export type AssetId = z.infer<typeof assetIdSchema>;
export type EvidenceId = z.infer<typeof evidenceIdSchema>;
export type TaskNodeId = z.infer<typeof taskNodeIdSchema>;
export type TaskAttemptId = z.infer<typeof taskAttemptIdSchema>;
export type CheckpointId = z.infer<typeof checkpointIdSchema>;
export type WorkflowRunId = z.infer<typeof workflowRunIdSchema>;

/** ISO-8601 timestamp with an explicit UTC or numeric offset. */
export const timestampSchema = z.string().datetime({ offset: true });

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([z.string(), z.number().finite(), z.boolean(), z.null(), z.array(jsonValueSchema), z.record(jsonValueSchema)])
);

export const jsonObjectSchema: z.ZodType<JsonObject> = z.record(jsonValueSchema);

export function hasDuplicates(values: readonly string[]): boolean {
  return new Set(values).size !== values.length;
}

export function isAfterOrEqual(earlier: string, later: string): boolean {
  return Date.parse(later) >= Date.parse(earlier);
}
