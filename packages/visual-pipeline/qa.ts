import { visualShotSchema, type VisualShot } from "./schemas";
import { SceneRegistry } from "./registry";

export type VisualQaIssueCode =
  | "invalid_shot"
  | "unknown_scene"
  | "invalid_props"
  | "empty_props"
  | "duration_out_of_range"
  | "text_overflow"
  | "duplicate_scene";

export interface VisualQaIssue {
  code: VisualQaIssueCode;
  severity: "warning" | "error";
  shotId: string;
  message: string;
  details?: Record<string, unknown>;
}

export interface VisualQaReport {
  passed: boolean;
  issues: VisualQaIssue[];
  checkedShots: number;
}

export function runVisualQa(shotsInput: readonly unknown[], registry: SceneRegistry): VisualQaReport {
  const issues: VisualQaIssue[] = [];
  let previousSceneId: string | undefined;

  for (const [index, shotInput] of shotsInput.entries()) {
    const shotResult = visualShotSchema.safeParse(shotInput);
    const fallbackId = typeof shotInput === "object" && shotInput !== null && "shotId" in shotInput
      ? String((shotInput as { shotId?: unknown }).shotId)
      : `shot-at-index-${index}`;

    if (!shotResult.success) {
      issues.push({
        code: "invalid_shot",
        severity: "error",
        shotId: fallbackId,
        message: shotResult.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")
      });
      continue;
    }

    const shot: VisualShot = shotResult.data;
    if (isEmptyProps(shot.props)) {
      issues.push({
        code: "empty_props",
        severity: "error",
        shotId: shot.shotId,
        message: `Scene ${shot.sceneId} has no usable props.`
      });
    }

    const definition = registry.get(shot.sceneId);
    if (definition) {
      const duration = shot.endSeconds - shot.startSeconds;
      if (duration < definition.duration.minSeconds || duration > definition.duration.maxSeconds) {
        issues.push({
          code: "duration_out_of_range",
          severity: "error",
          shotId: shot.shotId,
          message: `Scene ${shot.sceneId} duration ${duration}s is outside ${definition.duration.minSeconds}-${definition.duration.maxSeconds}s.`,
          details: { durationSeconds: duration, ...definition.duration }
        });
      }
    }

    const validation = registry.validate(shot.sceneId, shot.props);
    if (!validation.success) {
      issues.push({
        code: validation.code,
        severity: "error",
        shotId: shot.shotId,
        message: validation.message
      });
    } else {
      const displayText = validation.definition.extractDisplayText(validation.props);
      const characterCount = displayText.reduce((sum, value) => sum + [...value].length, 0);
      const longestText = Math.max(0, ...displayText.map((value) => [...value].length));
      const budget = validation.definition.textBudget;
      if (characterCount > budget.maxCharacters || longestText > budget.maxLongestText || displayText.length > budget.maxTextItems) {
        issues.push({
          code: "text_overflow",
          severity: "error",
          shotId: shot.shotId,
          message: `Scene ${shot.sceneId} exceeds its on-screen text budget.`,
          details: {
            characterCount,
            longestText,
            textItems: displayText.length,
            budget
          }
        });
      }
    }

    if (previousSceneId === shot.sceneId) {
      issues.push({
        code: "duplicate_scene",
        severity: "warning",
        shotId: shot.shotId,
        message: `Scene ${shot.sceneId} repeats in consecutive shots.`
      });
    }
    previousSceneId = shot.sceneId;
  }

  return {
    passed: !issues.some((issue) => issue.severity === "error"),
    issues,
    checkedShots: shotsInput.length
  };
}

function isEmptyProps(value: Record<string, unknown>): boolean {
  const values = Object.values(value);
  if (values.length === 0) return true;
  return values.every((item) => {
    if (item === null || item === undefined) return true;
    if (typeof item === "string") return item.trim().length === 0;
    if (Array.isArray(item)) return item.length === 0;
    return false;
  });
}
