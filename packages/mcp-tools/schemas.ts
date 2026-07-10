import { z, type ZodType } from "zod";

export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };

export type JsonSchemaTypeName =
  | "null"
  | "boolean"
  | "object"
  | "array"
  | "number"
  | "integer"
  | "string";

/** A deliberately small, deterministic subset of JSON Schema. */
export interface JsonSchemaLite {
  readonly type?: JsonSchemaTypeName | readonly JsonSchemaTypeName[];
  readonly title?: string;
  readonly description?: string;
  readonly enum?: readonly JsonValue[];
  readonly const?: JsonValue;
  readonly properties?: Readonly<Record<string, JsonSchemaLite>>;
  readonly required?: readonly string[];
  readonly additionalProperties?: boolean | JsonSchemaLite;
  readonly items?: JsonSchemaLite;
  readonly minItems?: number;
  readonly maxItems?: number;
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly pattern?: string;
  readonly format?: "uri" | "date-time";
  readonly minimum?: number;
  readonly maximum?: number;
  readonly exclusiveMinimum?: number;
  readonly exclusiveMaximum?: number;
  readonly anyOf?: readonly JsonSchemaLite[];
  readonly oneOf?: readonly JsonSchemaLite[];
  readonly allOf?: readonly JsonSchemaLite[];
}

export interface McpToolDescriptor {
  readonly name: string;
  readonly description?: string;
  readonly version?: string;
  readonly inputSchema: Readonly<Record<string, unknown>>;
  readonly outputSchema?: Readonly<Record<string, unknown>>;
  readonly annotations?: Readonly<Record<string, unknown>>;
}

const jsonValueSchema: ZodType<JsonValue> = z.lazy(() => z.union([
  z.null(),
  z.boolean(),
  z.number().finite(),
  z.string(),
  z.array(jsonValueSchema),
  z.record(jsonValueSchema)
]));

const typeNameSchema = z.enum([
  "null",
  "boolean",
  "object",
  "array",
  "number",
  "integer",
  "string"
]);

export const jsonSchemaLiteSchema: ZodType<JsonSchemaLite> = z.lazy(() => z.object({
  type: z.union([typeNameSchema, z.array(typeNameSchema).min(1)]).optional(),
  title: z.string().optional(),
  description: z.string().optional(),
  enum: z.array(jsonValueSchema).min(1).optional(),
  const: jsonValueSchema.optional(),
  properties: z.record(jsonSchemaLiteSchema).optional(),
  required: z.array(z.string()).optional(),
  additionalProperties: z.union([z.boolean(), jsonSchemaLiteSchema]).optional(),
  items: jsonSchemaLiteSchema.optional(),
  minItems: z.number().int().nonnegative().optional(),
  maxItems: z.number().int().nonnegative().optional(),
  minLength: z.number().int().nonnegative().optional(),
  maxLength: z.number().int().nonnegative().optional(),
  pattern: z.string().optional(),
  format: z.enum(["uri", "date-time"]).optional(),
  minimum: z.number().finite().optional(),
  maximum: z.number().finite().optional(),
  exclusiveMinimum: z.number().finite().optional(),
  exclusiveMaximum: z.number().finite().optional(),
  anyOf: z.array(jsonSchemaLiteSchema).min(1).optional(),
  oneOf: z.array(jsonSchemaLiteSchema).min(1).optional(),
  allOf: z.array(jsonSchemaLiteSchema).min(1).optional()
}).strict());

export const mcpToolDescriptorSchema: ZodType<McpToolDescriptor> = z.object({
  name: z.string().trim().min(1).max(128).regex(/^[A-Za-z0-9._-]+$/u),
  description: z.string().optional(),
  version: z.string().optional(),
  inputSchema: z.record(z.unknown()),
  outputSchema: z.record(z.unknown()).optional(),
  annotations: z.record(z.unknown()).optional()
}).passthrough();

export const mcpToolDescriptorListSchema = z.array(mcpToolDescriptorSchema);

export function parseJsonSchemaLite(value: unknown): JsonSchemaLite {
  return jsonSchemaLiteSchema.parse(value);
}

export function parseMcpToolList(value: unknown): readonly McpToolDescriptor[] {
  const tools = Array.isArray(value)
    ? value
    : isRecord(value) && Array.isArray(value.tools)
      ? value.tools
      : value;
  return mcpToolDescriptorListSchema.parse(tools);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
