import { createBuiltinSceneRegistry, type BuiltinSceneId } from "./builtins";
import {
  scriptBeatPlanSchema,
  visualScenePlanSchema,
  type ScriptBeat,
  type ScriptBeatPlan,
  type VisualScenePlan,
  type VisualShot
} from "./schemas";

const PURPOSE_SCENES: Record<ScriptBeat["purpose"], BuiltinSceneId> = {
  hook: "title",
  context: "callout",
  evidence: "dashboard",
  comparison: "comparison",
  timeline: "timeline",
  process: "process",
  demonstration: "code",
  quote: "quote",
  takeaway: "callout"
};

export function generateFallbackShots(input: ScriptBeatPlan): VisualScenePlan {
  const plan = scriptBeatPlanSchema.parse(input);
  const registry = createBuiltinSceneRegistry();
  const shots: VisualShot[] = plan.beats.map((beat, index) => {
    const sceneId = PURPOSE_SCENES[beat.purpose];
    const props = fallbackProps(sceneId, beat);
    const propsValidation = registry.validate(sceneId, props);
    if (!propsValidation.success) {
      throw new Error(`Built-in fallback produced invalid props for ${sceneId}: ${propsValidation.message}`);
    }

    return {
      shotId: `shot-${String(index + 1).padStart(3, "0")}`,
      beatId: beat.beatId,
      sceneId,
      startSeconds: beat.startSeconds,
      endSeconds: beat.endSeconds,
      props: propsValidation.props,
      transition: index === 0 ? "fade" : "cut",
      rationale: `Deterministic ${beat.purpose} fallback using the registered ${sceneId} scene.`
    };
  });

  return visualScenePlanSchema.parse({
    shots,
    totalDurationSeconds: plan.totalDurationSeconds
  });
}

function fallbackProps(sceneId: BuiltinSceneId, beat: ScriptBeat): Record<string, unknown> {
  const display = beat.onScreenText.length > 0 ? beat.onScreenText : [firstClause(beat.narration)];
  const title = display[0] ?? firstClause(beat.narration);
  const supporting = display.slice(1, 7);
  const points = supporting.length > 0 ? supporting : [firstClause(beat.narration, 36)];

  switch (sceneId) {
    case "title":
      // Title scenes use the same 42-character per-line budget as the visual
      // QA contract.  A longer subtitle would pass schema validation but still
      // overflow in the actual composition.
      return { title, subtitle: firstClause(beat.narration, 42) };
    case "timeline":
    case "process":
      return { title, nodes: points };
    case "quote":
    case "comparison":
    case "dashboard":
    case "code":
    case "callout":
      return { title, points };
  }
}

function firstClause(value: string, maxLength = 42): string {
  const normalized = value.trim().replace(/\s+/g, " ");
  const clause = normalized.split(/[。！？!?；;]/, 1)[0]?.trim() || normalized;
  return clause.length <= maxLength ? clause : `${clause.slice(0, Math.max(1, maxLength - 1))}…`;
}
