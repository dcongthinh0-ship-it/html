import { z } from "zod";
import { scriptBeatSchema } from "./schemas";
import { SceneRegistry } from "./registry";

const nonBlankTextSchema = z.string().trim().min(1);

export const visualDirectorSelectionRequestSchema = z.object({
  beat: scriptBeatSchema,
  allowedSceneIds: z.array(nonBlankTextSchema).min(1),
  previousSceneIds: z.array(nonBlankTextSchema).max(5).default([]),
  brand: z.object({
    aspectRatio: z.enum(["16:9", "9:16", "1:1"]).default("16:9"),
    palette: z.array(nonBlankTextSchema).min(2).default(["#2F74FF", "#111827"]),
    tone: nonBlankTextSchema.default("清晰、现代")
  }).default({})
}).strict();

export const visualDirectorSelectionSchema = z.object({
  beatId: nonBlankTextSchema,
  sceneId: nonBlankTextSchema,
  props: z.record(z.unknown()),
  rationale: nonBlankTextSchema,
  confidence: z.number().min(0).max(1)
}).strict();

export type VisualDirectorSelectionRequest = z.infer<typeof visualDirectorSelectionRequestSchema>;
export type VisualDirectorSelection = z.infer<typeof visualDirectorSelectionSchema>;

export interface VisualDirectorSelectionIssue {
  code: "invalid_contract" | "beat_mismatch" | "scene_not_allowed" | "unknown_scene" | "invalid_props" | "repeated_scene";
  message: string;
}

export type VisualDirectorSelectionValidation =
  | { success: true; selection: VisualDirectorSelection; warnings: VisualDirectorSelectionIssue[] }
  | { success: false; issues: VisualDirectorSelectionIssue[] };

export function validateVisualDirectorSelection(
  requestInput: unknown,
  selectionInput: unknown,
  registry: SceneRegistry
): VisualDirectorSelectionValidation {
  const requestResult = visualDirectorSelectionRequestSchema.safeParse(requestInput);
  const selectionResult = visualDirectorSelectionSchema.safeParse(selectionInput);
  const issues: VisualDirectorSelectionIssue[] = [];

  if (!requestResult.success) {
    issues.push({ code: "invalid_contract", message: requestResult.error.issues.map((issue) => issue.message).join("; ") });
  }
  if (!selectionResult.success) {
    issues.push({ code: "invalid_contract", message: selectionResult.error.issues.map((issue) => issue.message).join("; ") });
  }
  if (!requestResult.success || !selectionResult.success) return { success: false, issues };

  const request = requestResult.data;
  const selection = selectionResult.data;

  if (selection.beatId !== request.beat.beatId) {
    issues.push({ code: "beat_mismatch", message: `Selection targets ${selection.beatId}, expected ${request.beat.beatId}.` });
  }
  if (!request.allowedSceneIds.includes(selection.sceneId)) {
    issues.push({ code: "scene_not_allowed", message: `Scene ${selection.sceneId} is not allowed for this decision.` });
  }

  const sceneResult = registry.validate(selection.sceneId, selection.props);
  if (!sceneResult.success) {
    issues.push({ code: sceneResult.code, message: sceneResult.message });
  }

  if (issues.length > 0) return { success: false, issues };

  const warnings: VisualDirectorSelectionIssue[] = [];
  if (request.previousSceneIds.at(-1) === selection.sceneId) {
    warnings.push({ code: "repeated_scene", message: `Scene ${selection.sceneId} repeats the preceding visual layout.` });
  }

  return { success: true, selection, warnings };
}
