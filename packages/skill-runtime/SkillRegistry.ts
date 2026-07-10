import { defineSkill, type SkillDefinition } from "./SkillDefinition";
import { compareVersions } from "./version";

export class SkillRegistry {
  private readonly definitions = new Map<string, Map<string, SkillDefinition>>();

  register<TInput, TOutput>(
    definition: SkillDefinition<TInput, TOutput>
  ): SkillDefinition<TInput, TOutput> {
    const immutableDefinition = defineSkill(definition);
    const versions = this.definitions.get(immutableDefinition.id)
      ?? new Map<string, SkillDefinition>();

    if (versions.has(immutableDefinition.version)) {
      throw new Error(
        `Skill already registered: ${immutableDefinition.id}@${immutableDefinition.version}`
      );
    }

    versions.set(immutableDefinition.version, immutableDefinition as SkillDefinition);
    this.definitions.set(immutableDefinition.id, versions);
    return immutableDefinition;
  }

  resolve<TInput = unknown, TOutput = unknown>(
    id: string,
    version?: string
  ): SkillDefinition<TInput, TOutput> | undefined {
    const versions = this.definitions.get(id.trim());
    if (!versions) return undefined;
    if (version !== undefined) {
      return versions.get(version.trim()) as SkillDefinition<TInput, TOutput> | undefined;
    }

    const latest = [...versions.keys()].sort((left, right) => {
      return compareVersions(left, right) || compareText(left, right);
    }).at(-1);
    return latest
      ? versions.get(latest) as SkillDefinition<TInput, TOutput>
      : undefined;
  }

  require<TInput = unknown, TOutput = unknown>(
    id: string,
    version?: string
  ): SkillDefinition<TInput, TOutput> {
    const definition = this.resolve<TInput, TOutput>(id, version);
    if (!definition) {
      throw new Error(`Skill not registered: ${id}${version ? `@${version}` : ""}`);
    }
    return definition;
  }

  has(id: string, version?: string): boolean {
    return this.resolve(id, version) !== undefined;
  }

  list(id?: string): readonly SkillDefinition[] {
    const definitions = id
      ? [...(this.definitions.get(id.trim())?.values() ?? [])]
      : [...this.definitions.values()].flatMap((versions) => [...versions.values()]);

    return Object.freeze(definitions.sort((left, right) => {
      const idOrder = compareText(left.id, right.id);
      return idOrder || compareVersions(left.version, right.version)
        || compareText(left.version, right.version);
    }));
  }
}

function compareText(left: string, right: string): number {
  return left === right ? 0 : left < right ? -1 : 1;
}
