import { z, type ZodType } from "zod";
import { defineSkill, type SkillDefinition } from "./SkillDefinition";

const criterionSchema = z.object({
  id: z.string().min(1),
  description: z.string().min(1),
  weight: z.number().positive(),
  minimumScore: z.number().min(0).max(1).optional()
}).strict();

const frontmatterSchema = z.object({
  id: z.string().min(1),
  version: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  requiredTools: z.array(z.string().min(1)).default([]),
  agentCompatibility: z.array(z.string().min(1)).default([]),
  evaluationRubric: z.object({
    minimumPassingScore: z.number().min(0).max(1),
    criteria: z.array(criterionSchema).min(1)
  }).strict()
}).strict();

export interface MarkdownSkillLoaderOptions<TInput, TOutput> {
  readonly inputSchema: ZodType<TInput>;
  readonly outputSchema: ZodType<TOutput>;
  readonly sourceName?: string;
}

export function loadSkillFromMarkdown<TInput, TOutput>(
  markdown: string,
  options: MarkdownSkillLoaderOptions<TInput, TOutput>
): SkillDefinition<TInput, TOutput> {
  const sourceName = options.sourceName?.trim() || "skill markdown";
  try {
    const { frontmatter, body } = splitFrontmatter(markdown);
    const metadata = frontmatterSchema.parse(parseFrontmatter(frontmatter));
    return defineSkill({
      ...metadata,
      instructions: body,
      inputSchema: options.inputSchema,
      outputSchema: options.outputSchema
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid ${sourceName}: ${message}`, { cause: error });
  }
}

interface ParsedLine {
  readonly indent: number;
  readonly text: string;
  readonly lineNumber: number;
}

function splitFrontmatter(markdown: string): { frontmatter: string; body: string } {
  if (typeof markdown !== "string") throw new Error("content must be a string");
  const normalized = markdown.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  if (lines[0]?.trim() !== "---") {
    throw new Error("frontmatter must start with --- on the first line");
  }

  const closingIndex = lines.findIndex((line, index) => index > 0 && line.trim() === "---");
  if (closingIndex < 0) throw new Error("frontmatter is missing its closing ---");

  return {
    frontmatter: lines.slice(1, closingIndex).join("\n"),
    body: lines.slice(closingIndex + 1).join("\n").trim()
  };
}

function parseFrontmatter(source: string): Record<string, unknown> {
  const lines: ParsedLine[] = [];
  for (const [index, rawLine] of source.split("\n").entries()) {
    if (rawLine.includes("\t")) {
      throw new Error(`tabs are not supported in frontmatter (line ${index + 2})`);
    }
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const indent = rawLine.length - rawLine.trimStart().length;
    lines.push({ indent, text: rawLine.trimStart(), lineNumber: index + 2 });
  }
  if (!lines.length) throw new Error("frontmatter cannot be empty");
  if (lines[0]?.indent !== 0) throw new Error("frontmatter root must not be indented");

  const [parsed, nextIndex] = parseBlock(lines, 0, 0);
  if (nextIndex !== lines.length) {
    throw new Error(`unexpected content on frontmatter line ${lines[nextIndex]?.lineNumber}`);
  }
  if (!isPlainRecord(parsed)) throw new Error("frontmatter root must be an object");
  return parsed;
}

function parseBlock(
  lines: readonly ParsedLine[],
  startIndex: number,
  indent: number
): [unknown, number] {
  const line = lines[startIndex];
  if (!line || line.indent !== indent) {
    throw new Error(`invalid indentation on frontmatter line ${line?.lineNumber ?? "unknown"}`);
  }
  return line.text === "-" || line.text.startsWith("- ")
    ? parseSequence(lines, startIndex, indent)
    : parseMap(lines, startIndex, indent);
}

function parseMap(
  lines: readonly ParsedLine[],
  startIndex: number,
  indent: number
): [Record<string, unknown>, number] {
  const result: Record<string, unknown> = {};
  let index = startIndex;

  while (index < lines.length) {
    const line = lines[index]!;
    if (line.indent < indent) break;
    if (line.indent > indent) {
      throw new Error(`unexpected indentation on frontmatter line ${line.lineNumber}`);
    }
    if (line.text === "-" || line.text.startsWith("- ")) break;

    const { key, rawValue } = parseEntry(line.text, line.lineNumber);
    if (Object.hasOwn(result, key)) {
      throw new Error(`duplicate frontmatter key '${key}' on line ${line.lineNumber}`);
    }
    index += 1;

    if (rawValue) {
      result[key] = parseScalar(rawValue, line.lineNumber);
      continue;
    }
    const next = lines[index];
    if (!next || next.indent <= indent) {
      throw new Error(`frontmatter key '${key}' has no value (line ${line.lineNumber})`);
    }
    [result[key], index] = parseBlock(lines, index, next.indent);
  }
  return [result, index];
}

function parseSequence(
  lines: readonly ParsedLine[],
  startIndex: number,
  indent: number
): [unknown[], number] {
  const result: unknown[] = [];
  let index = startIndex;

  while (index < lines.length) {
    const line = lines[index]!;
    if (line.indent < indent) break;
    if (line.indent !== indent || !(line.text === "-" || line.text.startsWith("- "))) break;

    const itemText = line.text.slice(1).trimStart();
    index += 1;
    if (!itemText) {
      const next = lines[index];
      if (!next || next.indent <= indent) {
        throw new Error(`list item has no value (line ${line.lineNumber})`);
      }
      let item: unknown;
      [item, index] = parseBlock(lines, index, next.indent);
      result.push(item);
      continue;
    }

    if (looksLikeEntry(itemText)) {
      const item: Record<string, unknown> = {};
      const { key, rawValue } = parseEntry(itemText, line.lineNumber);
      if (rawValue) {
        item[key] = parseScalar(rawValue, line.lineNumber);
      } else {
        const next = lines[index];
        if (!next || next.indent <= indent) {
          throw new Error(`frontmatter key '${key}' has no value (line ${line.lineNumber})`);
        }
        [item[key], index] = parseBlock(lines, index, next.indent);
      }

      const continuation = lines[index];
      if (continuation && continuation.indent > indent) {
        let extra: unknown;
        [extra, index] = parseBlock(lines, index, continuation.indent);
        if (!isPlainRecord(extra)) {
          throw new Error(`list object continuation must be a map (line ${continuation.lineNumber})`);
        }
        for (const [extraKey, value] of Object.entries(extra)) {
          if (Object.hasOwn(item, extraKey)) {
            throw new Error(`duplicate frontmatter key '${extraKey}' on line ${continuation.lineNumber}`);
          }
          item[extraKey] = value;
        }
      }
      result.push(item);
      continue;
    }

    result.push(parseScalar(itemText, line.lineNumber));
    const next = lines[index];
    if (next && next.indent > indent) {
      throw new Error(`scalar list item cannot have nested content (line ${next.lineNumber})`);
    }
  }
  return [result, index];
}

function parseEntry(text: string, lineNumber: number): { key: string; rawValue: string } {
  const separator = text.indexOf(":");
  if (separator <= 0) throw new Error(`expected key: value on frontmatter line ${lineNumber}`);
  const key = text.slice(0, separator).trim();
  if (!/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(key)) {
    throw new Error(`invalid frontmatter key '${key}' on line ${lineNumber}`);
  }
  return { key, rawValue: text.slice(separator + 1).trim() };
}

function looksLikeEntry(text: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9_.-]*\s*:/.test(text);
}

function parseScalar(rawValue: string, lineNumber: number): unknown {
  if (rawValue.startsWith("[") || rawValue.startsWith("{")) {
    try {
      return JSON.parse(rawValue);
    } catch {
      throw new Error(`invalid inline JSON on frontmatter line ${lineNumber}`);
    }
  }
  if (rawValue.startsWith('"')) {
    try {
      const parsed = JSON.parse(rawValue);
      if (typeof parsed !== "string") throw new Error();
      return parsed;
    } catch {
      throw new Error(`invalid quoted string on frontmatter line ${lineNumber}`);
    }
  }
  if (rawValue.startsWith("'")) {
    if (!rawValue.endsWith("'") || rawValue.length < 2) {
      throw new Error(`invalid quoted string on frontmatter line ${lineNumber}`);
    }
    return rawValue.slice(1, -1).replace(/''/g, "'");
  }
  if (rawValue === "true") return true;
  if (rawValue === "false") return false;
  if (rawValue === "null") return null;
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(rawValue)) return Number(rawValue);
  return rawValue;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
