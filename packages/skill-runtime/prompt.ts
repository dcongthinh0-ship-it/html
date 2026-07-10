import type { SkillDefinition } from "./SkillDefinition";

export interface SkillPromptContext {
  readonly agentId?: string;
  readonly task?: string;
  readonly values?: Readonly<Record<string, unknown>>;
}

export class SkillPromptCompiler {
  compile(skill: SkillDefinition, context: SkillPromptContext = {}): string {
    const sections = [
      [
        "# Skill",
        `ID: ${skill.id}@${skill.version}`,
        `Name: ${skill.name}`,
        `Description: ${skill.description}`
      ].join("\n"),
      renderList("Required tools", skill.requiredTools),
      renderList("Compatible agents", skill.agentCompatibility.length
        ? skill.agentCompatibility
        : ["*"]),
      ["## Instructions", skill.instructions].join("\n"),
      renderRubric(skill)
    ];

    const runtime = renderRuntimeContext(context);
    if (runtime) sections.push(runtime);
    return `${sections.join("\n\n")}\n`;
  }
}

const defaultCompiler = new SkillPromptCompiler();

export function compileSkillPrompt(
  skill: SkillDefinition,
  context: SkillPromptContext = {}
): string {
  return defaultCompiler.compile(skill, context);
}

function renderList(title: string, values: readonly string[]): string {
  const sorted = [...values].sort(compareText);
  return [`## ${title}`, ...sorted.map((value) => `- ${value}`)].join("\n");
}

function renderRubric(skill: SkillDefinition): string {
  const criteria = [...skill.evaluationRubric.criteria]
    .sort((left, right) => compareText(left.id, right.id))
    .map((criterion) => {
      const minimum = criterion.minimumScore === undefined
        ? ""
        : `; minimum: ${formatNumber(criterion.minimumScore)}`;
      return `- ${criterion.id} (weight: ${formatNumber(criterion.weight)}${minimum}): ${criterion.description}`;
    });

  return [
    "## Evaluation rubric",
    `Passing score: ${formatNumber(skill.evaluationRubric.minimumPassingScore)}`,
    ...criteria
  ].join("\n");
}

function renderRuntimeContext(context: SkillPromptContext): string | undefined {
  const lines: string[] = [];
  if (context.agentId !== undefined) lines.push(`Agent: ${context.agentId.trim()}`);
  if (context.task !== undefined) lines.push(`Task: ${context.task.trim()}`);
  if (context.values !== undefined) lines.push(`Values: ${stableStringify(context.values)}`);
  return lines.length ? ["## Runtime context", ...lines].join("\n") : undefined;
}

function stableStringify(value: unknown): string {
  const visiting = new Set<object>();

  const normalize = (current: unknown): unknown => {
    if (current === null || typeof current === "string" || typeof current === "boolean") {
      return current;
    }
    if (typeof current === "number") {
      if (!Number.isFinite(current)) throw new Error("Prompt context contains a non-finite number");
      return current;
    }
    if (current instanceof Date) return current.toISOString();
    if (Array.isArray(current)) {
      if (visiting.has(current)) throw new Error("Prompt context contains a circular value");
      visiting.add(current);
      const result = current.map(normalize);
      visiting.delete(current);
      return result;
    }
    if (typeof current === "object") {
      if (visiting.has(current)) throw new Error("Prompt context contains a circular value");
      visiting.add(current);
      const record = current as Record<string, unknown>;
      const result: Record<string, unknown> = {};
      for (const key of Object.keys(record).sort(compareText)) {
        if (record[key] !== undefined) result[key] = normalize(record[key]);
      }
      visiting.delete(current);
      return result;
    }
    throw new Error(`Prompt context contains unsupported value: ${typeof current}`);
  };

  return JSON.stringify(normalize(value));
}

function formatNumber(value: number): string {
  return Number.isInteger(value) ? value.toString() : value.toString();
}

function compareText(left: string, right: string): number {
  return left === right ? 0 : left < right ? -1 : 1;
}
