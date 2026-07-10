import { z, type ZodType } from "zod";
import type { JsonSchemaLite, JsonSchemaTypeName, JsonValue } from "./schemas";

interface ValidationIssue {
  readonly path: readonly (string | number)[];
  readonly message: string;
}

export function jsonSchemaLiteToZod(
  schema: JsonSchemaLite,
  label = "value"
): ZodType<unknown> {
  assertValidPatterns(schema);
  return z.unknown().superRefine((value, context) => {
    for (const issue of validate(value, schema, [])) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${label}: ${issue.message}`,
        path: [...issue.path]
      });
    }
  });
}

function validate(
  value: unknown,
  schema: JsonSchemaLite,
  path: readonly (string | number)[]
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const allowedTypes = schema.type === undefined
    ? []
    : Array.isArray(schema.type)
      ? schema.type
      : [schema.type];
  if (allowedTypes.length > 0 && !allowedTypes.some((type) => matchesType(value, type))) {
    return [{ path, message: `expected ${allowedTypes.join(" or ")}` }];
  }

  if (schema.const !== undefined && !jsonEquals(value, schema.const)) {
    issues.push({ path, message: "does not equal the required constant" });
  }
  if (schema.enum && !schema.enum.some((candidate) => jsonEquals(value, candidate))) {
    issues.push({ path, message: "is not one of the allowed values" });
  }

  validateCompositions(value, schema, path, issues);

  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      issues.push({ path, message: `must contain at least ${schema.minLength} characters` });
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      issues.push({ path, message: `must contain at most ${schema.maxLength} characters` });
    }
    if (schema.pattern !== undefined && !new RegExp(schema.pattern, "u").test(value)) {
      issues.push({ path, message: `must match /${schema.pattern}/` });
    }
    if (schema.format === "uri" && !isUrl(value)) {
      issues.push({ path, message: "must be a valid URI" });
    }
    if (schema.format === "date-time" && !isDateTime(value)) {
      issues.push({ path, message: "must be a valid date-time" });
    }
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    if (schema.minimum !== undefined && value < schema.minimum) {
      issues.push({ path, message: `must be at least ${schema.minimum}` });
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      issues.push({ path, message: `must be at most ${schema.maximum}` });
    }
    if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) {
      issues.push({ path, message: `must be greater than ${schema.exclusiveMinimum}` });
    }
    if (schema.exclusiveMaximum !== undefined && value >= schema.exclusiveMaximum) {
      issues.push({ path, message: `must be less than ${schema.exclusiveMaximum}` });
    }
  }

  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      issues.push({ path, message: `must contain at least ${schema.minItems} items` });
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      issues.push({ path, message: `must contain at most ${schema.maxItems} items` });
    }
    if (schema.items) {
      value.forEach((item, index) => issues.push(...validate(item, schema.items!, [...path, index])));
    }
  }

  if (isRecord(value)) {
    const properties = schema.properties ?? {};
    for (const required of schema.required ?? []) {
      if (!Object.prototype.hasOwnProperty.call(value, required)) {
        issues.push({ path: [...path, required], message: "is required" });
      }
    }
    for (const [key, propertyValue] of Object.entries(value)) {
      const propertySchema = properties[key];
      if (propertySchema) {
        issues.push(...validate(propertyValue, propertySchema, [...path, key]));
      } else if (schema.additionalProperties === false) {
        issues.push({ path: [...path, key], message: "is not an allowed property" });
      } else if (typeof schema.additionalProperties === "object") {
        issues.push(...validate(propertyValue, schema.additionalProperties, [...path, key]));
      }
    }
  }

  return issues;
}

function validateCompositions(
  value: unknown,
  schema: JsonSchemaLite,
  path: readonly (string | number)[],
  issues: ValidationIssue[]
): void {
  if (schema.allOf) {
    for (const candidate of schema.allOf) issues.push(...validate(value, candidate, path));
  }
  if (schema.anyOf && !schema.anyOf.some((candidate) => validate(value, candidate, path).length === 0)) {
    issues.push({ path, message: "does not match any allowed schema" });
  }
  if (schema.oneOf) {
    const matches = schema.oneOf.filter((candidate) => validate(value, candidate, path).length === 0);
    if (matches.length !== 1) issues.push({ path, message: "must match exactly one allowed schema" });
  }
}

function matchesType(value: unknown, type: JsonSchemaTypeName): boolean {
  switch (type) {
    case "null": return value === null;
    case "boolean": return typeof value === "boolean";
    case "object": return isRecord(value);
    case "array": return Array.isArray(value);
    case "number": return typeof value === "number" && Number.isFinite(value);
    case "integer": return typeof value === "number" && Number.isInteger(value);
    case "string": return typeof value === "string";
  }
}

function assertValidPatterns(schema: JsonSchemaLite): void {
  if (schema.pattern !== undefined) new RegExp(schema.pattern, "u");
  for (const child of Object.values(schema.properties ?? {})) assertValidPatterns(child);
  if (schema.items) assertValidPatterns(schema.items);
  if (typeof schema.additionalProperties === "object") assertValidPatterns(schema.additionalProperties);
  for (const child of schema.anyOf ?? []) assertValidPatterns(child);
  for (const child of schema.oneOf ?? []) assertValidPatterns(child);
  for (const child of schema.allOf ?? []) assertValidPatterns(child);
}

function jsonEquals(value: unknown, expected: JsonValue): boolean {
  if (value === expected) return true;
  if (Array.isArray(value) && Array.isArray(expected)) {
    return value.length === expected.length
      && value.every((item, index) => jsonEquals(item, expected[index]!));
  }
  if (isRecord(value) && isRecord(expected)) {
    const valueKeys = Object.keys(value).sort();
    const expectedKeys = Object.keys(expected).sort();
    return valueKeys.length === expectedKeys.length
      && valueKeys.every((key, index) => key === expectedKeys[index]
        && jsonEquals(value[key], expected[key] as JsonValue));
  }
  return false;
}

function isUrl(value: string): boolean {
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

function isDateTime(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u.test(value)
    && !Number.isNaN(Date.parse(value));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
