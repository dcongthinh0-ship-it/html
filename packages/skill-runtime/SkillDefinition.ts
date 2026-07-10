import type { ZodType } from "zod";
import { assertValidVersion } from "./version";

export interface SkillEvaluationCriterion {
  readonly id: string;
  readonly description: string;
  readonly weight: number;
  readonly minimumScore?: number;
}

export interface SkillEvaluationRubric {
  readonly minimumPassingScore: number;
  readonly criteria: readonly SkillEvaluationCriterion[];
}

export interface SkillDefinition<TInput = unknown, TOutput = unknown> {
  readonly id: string;
  readonly version: string;
  readonly name: string;
  readonly description: string;
  readonly instructions: string;
  readonly inputSchema: ZodType<TInput>;
  readonly outputSchema: ZodType<TOutput>;
  readonly requiredTools: readonly string[];
  /** Empty or `["*"]` means the skill is compatible with every agent. */
  readonly agentCompatibility: readonly string[];
  readonly evaluationRubric: SkillEvaluationRubric;
}

/** Validates, copies and freezes a skill so registered definitions cannot drift. */
export function defineSkill<TInput, TOutput>(
  definition: SkillDefinition<TInput, TOutput>
): SkillDefinition<TInput, TOutput> {
  const id = requiredText(definition.id, "Skill id");
  const version = requiredText(definition.version, "Skill version");
  assertValidVersion(version);

  const name = requiredText(definition.name, "Skill name");
  const description = requiredText(definition.description, "Skill description");
  const instructions = normalizeInstructions(definition.instructions);
  if (!instructions) throw new Error("Skill instructions cannot be empty");

  assertZodSchema(definition.inputSchema, "inputSchema");
  assertZodSchema(definition.outputSchema, "outputSchema");

  const requiredTools = freezeStringList(definition.requiredTools, "required tool");
  const agentCompatibility = freezeStringList(
    definition.agentCompatibility,
    "compatible agent"
  );
  const evaluationRubric = freezeRubric(definition.evaluationRubric);

  return Object.freeze({
    id,
    version,
    name,
    description,
    instructions,
    inputSchema: definition.inputSchema,
    outputSchema: definition.outputSchema,
    requiredTools,
    agentCompatibility,
    evaluationRubric
  });
}

export function isSkillCompatibleWithAgent(
  skill: SkillDefinition,
  agentId: string
): boolean {
  const normalizedAgentId = agentId.trim();
  if (!normalizedAgentId) return false;
  return skill.agentCompatibility.length === 0
    || skill.agentCompatibility.includes("*")
    || skill.agentCompatibility.includes(normalizedAgentId);
}

function freezeRubric(rubric: SkillEvaluationRubric): SkillEvaluationRubric {
  if (!rubric || typeof rubric !== "object") {
    throw new Error("Skill evaluation rubric is required");
  }
  if (!isUnitScore(rubric.minimumPassingScore)) {
    throw new Error("Evaluation minimumPassingScore must be between 0 and 1");
  }
  if (!Array.isArray(rubric.criteria) || rubric.criteria.length === 0) {
    throw new Error("Evaluation rubric must contain at least one criterion");
  }

  const seen = new Set<string>();
  const criteria = rubric.criteria.map((criterion) => {
    if (!criterion || typeof criterion !== "object") {
      throw new Error("Evaluation criterion must be an object");
    }
    const id = requiredText(criterion.id, "Evaluation criterion id");
    if (seen.has(id)) throw new Error(`Duplicate evaluation criterion: ${id}`);
    seen.add(id);

    const description = requiredText(
      criterion.description,
      `Evaluation criterion ${id} description`
    );
    if (!Number.isFinite(criterion.weight) || criterion.weight <= 0) {
      throw new Error(`Evaluation criterion ${id} weight must be greater than 0`);
    }
    if (criterion.minimumScore !== undefined && !isUnitScore(criterion.minimumScore)) {
      throw new Error(`Evaluation criterion ${id} minimumScore must be between 0 and 1`);
    }

    return Object.freeze({
      id,
      description,
      weight: criterion.weight,
      ...(criterion.minimumScore === undefined
        ? {}
        : { minimumScore: criterion.minimumScore })
    });
  });

  return Object.freeze({
    minimumPassingScore: rubric.minimumPassingScore,
    criteria: Object.freeze(criteria)
  });
}

function freezeStringList(values: readonly string[], label: string): readonly string[] {
  if (!Array.isArray(values)) throw new Error(`Skill ${label} list must be an array`);
  const seen = new Set<string>();
  const normalized = values.map((value) => {
    const item = requiredText(value, `Skill ${label}`);
    if (seen.has(item)) throw new Error(`Duplicate skill ${label}: ${item}`);
    seen.add(item);
    return item;
  });
  return Object.freeze(normalized);
}

function assertZodSchema(value: unknown, field: string): asserts value is ZodType {
  if (!value || typeof value !== "object" || typeof (value as ZodType).safeParse !== "function") {
    throw new Error(`Skill ${field} must be a Zod schema`);
  }
}

function requiredText(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${label} cannot be empty`);
  }
  return value.trim();
}

function normalizeInstructions(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\r\n?/g, "\n").trim();
}

function isUnitScore(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
}
