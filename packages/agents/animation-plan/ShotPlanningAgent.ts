import {
  createBuiltinSceneRegistry,
  generateFallbackShots,
  runVisualQa,
  scriptBeatPlanSchema,
  type BeatPurpose
} from "@hot-explainer/visual-pipeline";

export interface StoryboardSceneInput {
  scene_id?: string;
  start_time?: number;
  end_time?: number;
  voiceover?: string;
  scene_layout?: string;
  on_screen_text?: string[];
}

const layoutPurpose: Record<string, BeatPurpose> = {
  "fullscreen-title": "hook",
  "quote-card": "quote",
  comparison: "comparison",
  flowchart: "process",
  dashboard: "evidence",
  timeline: "timeline",
  conclusion: "takeaway"
};

/** Converts legacy storyboard timing into a closed, schema-validated scene plan. */
export function planValidatedShots(storyboard: { scenes?: StoryboardSceneInput[]; video?: { duration_seconds?: number } }) {
  const scenes = (storyboard.scenes ?? []).filter((scene) => Number(scene.end_time) > Number(scene.start_time));
  const sentences: Array<{ sentenceId: string; order: number; text: string; estimatedDurationSeconds: number; keyPhrases: string[] }> = [];
  const beats: Array<{
    beatId: string;
    order: number;
    sentenceIds: string[];
    startSeconds: number;
    endSeconds: number;
    narration: string;
    purpose: BeatPurpose;
    onScreenText: string[];
  }> = [];

  for (const scene of scenes) {
    const start = Number(scene.start_time);
    const end = Number(scene.end_time);
    const chunks = Math.max(1, Math.ceil((end - start) / 12));
    const chunkDuration = (end - start) / chunks;
    for (let index = 0; index < chunks; index += 1) {
      const order = beats.length;
      const sentenceId = `sentence-${String(order + 1).padStart(3, "0")}`;
      const beatId = `beat-${String(order + 1).padStart(3, "0")}`;
      const narration = scene.voiceover?.trim() || scene.on_screen_text?.join("，") || "画面说明";
      sentences.push({ sentenceId, order, text: narration, estimatedDurationSeconds: chunkDuration, keyPhrases: scene.on_screen_text ?? [] });
      beats.push({
        beatId,
        order,
        sentenceIds: [sentenceId],
        startSeconds: Number((start + index * chunkDuration).toFixed(3)),
        endSeconds: Number((index === chunks - 1 ? end : start + (index + 1) * chunkDuration).toFixed(3)),
        narration,
        purpose: layoutPurpose[scene.scene_layout ?? ""] ?? (order === 0 ? "hook" : "context"),
        onScreenText: (scene.on_screen_text ?? []).filter(Boolean).slice(0, 8)
      });
    }
  }

  if (!beats.length) {
    throw new Error("Storyboard must contain at least one timed scene before shot planning");
  }
  const totalDurationSeconds = Math.max(storyboard.video?.duration_seconds ?? 0, beats.at(-1)?.endSeconds ?? 0);
  const beatPlan = scriptBeatPlanSchema.parse({ sentences, beats, totalDurationSeconds });
  const shotPlan = generateFallbackShots(beatPlan);
  const qa = runVisualQa(shotPlan.shots, createBuiltinSceneRegistry());
  return { beatPlan, shotPlan, qa };
}
