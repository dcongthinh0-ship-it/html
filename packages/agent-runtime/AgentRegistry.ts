import type { AgentDefinition } from "./AgentDefinition";
import { assertValidVersion, compareVersions } from "./version";

export class AgentRegistry {
  private readonly definitions = new Map<string, Map<string, AgentDefinition>>();

  register<TInput, TOutput>(definition: AgentDefinition<TInput, TOutput>): void {
    const id = definition.id.trim();
    if (!id) throw new Error("Agent id cannot be empty");
    assertValidVersion(definition.version);

    const versions = this.definitions.get(id) ?? new Map<string, AgentDefinition>();
    if (versions.has(definition.version)) {
      throw new Error(`Agent already registered: ${id}@${definition.version}`);
    }
    versions.set(definition.version, definition as AgentDefinition);
    this.definitions.set(id, versions);
  }

  resolve<TInput = unknown, TOutput = unknown>(
    id: string,
    version?: string
  ): AgentDefinition<TInput, TOutput> | undefined {
    const versions = this.definitions.get(id);
    if (!versions) return undefined;
    if (version) return versions.get(version) as AgentDefinition<TInput, TOutput> | undefined;

    const latestVersion = [...versions.keys()].sort(compareVersions).at(-1);
    return latestVersion
      ? versions.get(latestVersion) as AgentDefinition<TInput, TOutput>
      : undefined;
  }

  require<TInput = unknown, TOutput = unknown>(
    id: string,
    version?: string
  ): AgentDefinition<TInput, TOutput> {
    const definition = this.resolve<TInput, TOutput>(id, version);
    if (!definition) {
      throw new Error(`Agent not registered: ${id}${version ? `@${version}` : ""}`);
    }
    return definition;
  }

  has(id: string, version?: string): boolean {
    return this.resolve(id, version) !== undefined;
  }

  list(id?: string): readonly AgentDefinition[] {
    const definitions = id
      ? [...(this.definitions.get(id)?.values() ?? [])]
      : [...this.definitions.values()].flatMap((versions) => [...versions.values()]);
    return definitions.sort((left, right) => {
      const idOrder = left.id.localeCompare(right.id);
      return idOrder || compareVersions(left.version, right.version);
    });
  }
}
