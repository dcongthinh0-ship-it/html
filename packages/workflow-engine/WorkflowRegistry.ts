import {
  compareSemanticVersions,
  validateWorkflowDefinition,
  type WorkflowDefinition,
  type WorkflowDefinitionInput
} from "./definition";

export class WorkflowRegistry {
  private readonly definitions = new Map<string, Map<string, WorkflowDefinition>>();

  register(input: WorkflowDefinitionInput): WorkflowDefinition {
    const definition = validateWorkflowDefinition(input);
    const versions = this.definitions.get(definition.workflowId) ?? new Map<string, WorkflowDefinition>();
    if (versions.has(definition.version)) {
      throw new Error(`Workflow ${definition.workflowId}@${definition.version} is already registered`);
    }
    versions.set(definition.version, definition);
    this.definitions.set(definition.workflowId, versions);
    return definition;
  }

  resolve(workflowId: string, version?: string): WorkflowDefinition {
    const versions = this.definitions.get(workflowId);
    if (versions === undefined || versions.size === 0) throw new Error(`Workflow ${workflowId} is not registered`);
    if (version !== undefined) {
      const exact = versions.get(version);
      if (exact === undefined) throw new Error(`Workflow ${workflowId}@${version} is not registered`);
      return exact;
    }
    return [...versions.values()].sort((left, right) => compareSemanticVersions(right.version, left.version))[0]!;
  }

  list(workflowId?: string): WorkflowDefinition[] {
    const values = workflowId === undefined
      ? [...this.definitions.values()].flatMap((versions) => [...versions.values()])
      : [...(this.definitions.get(workflowId)?.values() ?? [])];
    return values.sort((left, right) => left.workflowId.localeCompare(right.workflowId) || compareSemanticVersions(right.version, left.version));
  }
}
