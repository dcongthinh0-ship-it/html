import type { ZodTypeAny } from "zod";

export interface SceneTextBudget {
  maxCharacters: number;
  maxLongestText: number;
  maxTextItems: number;
}

export interface SceneDefinition {
  id: string;
  componentName: string;
  modulePath: string;
  description: string;
  propsSchema: ZodTypeAny;
  duration: {
    minSeconds: number;
    maxSeconds: number;
  };
  textBudget: SceneTextBudget;
  extractDisplayText: (props: unknown) => string[];
}

export type SceneValidationResult =
  | { success: true; definition: SceneDefinition; props: Record<string, unknown> }
  | { success: false; code: "unknown_scene"; message: string }
  | { success: false; code: "invalid_props"; message: string; errors: string[] };

export class SceneRegistry {
  private readonly definitions = new Map<string, SceneDefinition>();

  constructor(definitions: readonly SceneDefinition[] = []) {
    for (const definition of definitions) this.register(definition);
  }

  register(definition: SceneDefinition): this {
    if (this.definitions.has(definition.id)) {
      throw new Error(`Scene already registered: ${definition.id}`);
    }
    if (definition.duration.minSeconds <= 0 || definition.duration.maxSeconds < definition.duration.minSeconds) {
      throw new Error(`Invalid duration range for scene: ${definition.id}`);
    }
    this.definitions.set(definition.id, definition);
    return this;
  }

  has(sceneId: string): boolean {
    return this.definitions.has(sceneId);
  }

  get(sceneId: string): SceneDefinition | undefined {
    return this.definitions.get(sceneId);
  }

  list(): SceneDefinition[] {
    return [...this.definitions.values()];
  }

  validate(sceneId: string, props: unknown): SceneValidationResult {
    const definition = this.get(sceneId);
    if (!definition) {
      return {
        success: false,
        code: "unknown_scene",
        message: `Unknown registered scene: ${sceneId}`
      };
    }

    const result = definition.propsSchema.safeParse(props);
    if (!result.success) {
      return {
        success: false,
        code: "invalid_props",
        message: `Props do not match scene ${sceneId}.`,
        errors: result.error.issues.map((issue) => `${issue.path.join(".") || "props"}: ${issue.message}`)
      };
    }

    return {
      success: true,
      definition,
      props: result.data as Record<string, unknown>
    };
  }
}
