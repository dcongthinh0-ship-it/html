import {
  createBuiltinSceneRegistry,
  generateFallbackShots,
  runVisualQa,
  scriptBeatPlanSchema,
  type BeatPurpose
} from "@hot-explainer/visual-pipeline";
import type { TimedVisualBeat, VisualLayout } from "../storyboard/StoryboardAgent";

export interface StoryboardSceneInput {
  scene_id?: string;
  narration_beat_id?: string;
  start_time?: number;
  end_time?: number;
  voiceover?: string;
  scene_layout?: string;
  on_screen_text?: string[];
}

export interface VisualTimelineQaIssue {
  code: "missing_beat_coverage" | "invalid_beat_duration" | "repeated_layout" | "static_interval" | "overlap";
  severity: "error" | "warning";
  message: string;
  beatId?: string;
}

const layoutPurpose: Record<VisualLayout, BeatPurpose> = {
  title: "hook",
  "source-card": "quote",
  comparison: "comparison",
  timeline: "timeline",
  flow: "process",
  data: "evidence",
  checklist: "demonstration",
  conclusion: "takeaway"
};

const legacyLayoutPurpose: Record<string, BeatPurpose> = {
  "fullscreen-title": "hook",
  "quote-card": "quote",
  comparison: "comparison",
  flowchart: "process",
  dashboard: "evidence",
  timeline: "timeline",
  conclusion: "takeaway"
};

/**
 * Converts one-to-one visual beats to the closed visual-pipeline scene plan.
 * Legacy scenes are accepted only for existing projects; new projects should
 * always provide timedVisualBeats generated from NarrationBeat IDs.
 */
export function planValidatedShots(storyboard: {
  scenes?: StoryboardSceneInput[];
  timedVisualBeats?: TimedVisualBeat[];
  timed_visual_beats?: TimedVisualBeat[];
  narrationBeatIds?: string[];
  narration_beat_ids?: string[];
  video?: { duration_seconds?: number };
}) {
  const timedVisualBeats = storyboard.timedVisualBeats ?? storyboard.timed_visual_beats ?? [];
  const usingCanonicalBeats = timedVisualBeats.length > 0;
  const sourceBeats = usingCanonicalBeats ? timedVisualBeats : legacyVisualBeats(storyboard.scenes ?? []);
  if (!sourceBeats.length) {
    throw new Error("Storyboard must contain at least one timed visual beat before shot planning");
  }

  const sentences = sourceBeats.map((visualBeat, order) => ({
    sentenceId: `sentence-${String(order + 1).padStart(3, "0")}`,
    order,
    text: visualBeat.narration,
    estimatedDurationSeconds: durationOf(visualBeat),
    keyPhrases: visualBeat.onScreenText
  }));
  const beats = sourceBeats.map((visualBeat, order) => ({
    beatId: visualBeat.narrationBeatId,
    order,
    sentenceIds: [`sentence-${String(order + 1).padStart(3, "0")}`],
    startSeconds: visualBeat.startSeconds,
    endSeconds: visualBeat.endSeconds,
    narration: visualBeat.narration,
    purpose: layoutPurpose[visualBeat.layout],
    onScreenText: visualBeat.onScreenText.slice(0, 8),
    visualIntent: visualBeat.visualIntent.description
  }));

  const totalDurationSeconds = Math.max(storyboard.video?.duration_seconds ?? 0, sourceBeats.at(-1)?.endSeconds ?? 0);
  const beatPlan = scriptBeatPlanSchema.parse({ sentences, beats, totalDurationSeconds });
  const shotPlan = generateFallbackShots(beatPlan);
  const qa = runVisualQa(shotPlan.shots, createBuiltinSceneRegistry());
  const timelineQa = validateTimedVisualBeats(sourceBeats, {
    requireShortBeats: usingCanonicalBeats,
    expectedNarrationBeatIds: storyboard.narrationBeatIds ?? storyboard.narration_beat_ids
  });
  return { beatPlan, shotPlan, qa, timelineQa, timedVisualBeats: sourceBeats };
}

/** Visual QA outside the generic scene registry: checks temporal coverage and rhythm. */
export function validateTimedVisualBeats(
  beats: Array<Pick<TimedVisualBeat, "id" | "narrationBeatId" | "layout" | "motion" | "startSeconds" | "endSeconds">>,
  options: { requireShortBeats?: boolean; expectedNarrationBeatIds?: string[] } = {}
) {
  const issues: VisualTimelineQaIssue[] = [];
  const narrationBeatIds = new Set<string>();
  let previousEnd = 0;
  let repeatedLayouts = 0;
  let previousLayout: VisualLayout | undefined;

  for (const beat of beats) {
    const duration = durationOf(beat);
    if (!beat.narrationBeatId || narrationBeatIds.has(beat.narrationBeatId)) {
      issues.push({ code: "missing_beat_coverage", severity: "error", beatId: beat.id, message: `Visual beat ${beat.id} is not uniquely linked to a narration beat.` });
    }
    narrationBeatIds.add(beat.narrationBeatId);

    if (beat.startSeconds < previousEnd - 0.001) {
      issues.push({ code: "overlap", severity: "error", beatId: beat.id, message: `Visual beat ${beat.id} overlaps the preceding beat.` });
    }
    previousEnd = Math.max(previousEnd, beat.endSeconds);

    if (options.requireShortBeats && (duration < 3 || duration > 8)) {
      issues.push({ code: "invalid_beat_duration", severity: "error", beatId: beat.id, message: `Visual beat ${beat.id} is ${duration}s; content-driven beats must be 3–8 seconds.` });
    }
    if (duration > 6 && beat.motion === "none") {
      issues.push({ code: "static_interval", severity: "error", beatId: beat.id, message: `Visual beat ${beat.id} is static for more than six seconds.` });
    }

    repeatedLayouts = beat.layout === previousLayout ? repeatedLayouts + 1 : 1;
    if (repeatedLayouts > 2) {
      issues.push({ code: "repeated_layout", severity: "error", beatId: beat.id, message: `Layout ${beat.layout} repeats more than twice in a row.` });
    }
    previousLayout = beat.layout;
  }

  for (const narrationBeatId of options.expectedNarrationBeatIds ?? []) {
    if (!narrationBeatIds.has(narrationBeatId)) {
      issues.push({ code: "missing_beat_coverage", severity: "error", beatId: narrationBeatId, message: `Narration beat ${narrationBeatId} has no visual beat.` });
    }
  }

  return { pass: !issues.some((issue) => issue.severity === "error"), issues };
}

function legacyVisualBeats(scenes: StoryboardSceneInput[]): TimedVisualBeat[] {
  let order = 0;
  return scenes
    .filter((scene) => Number(scene.end_time) > Number(scene.start_time))
    .flatMap((scene) => {
      const sceneStart = Number(scene.start_time);
      const sceneEnd = Number(scene.end_time);
      const chunks = Math.max(1, Math.ceil((sceneEnd - sceneStart) / 12));
      const chunkDuration = (sceneEnd - sceneStart) / chunks;
      const layout = legacyToLayout(scene.scene_layout, order);
      const narration = cleanText(scene.voiceover) || cleanList(scene.on_screen_text ?? []).join("，") || "画面说明";
      const onScreenText = cleanList(scene.on_screen_text ?? []).slice(0, 8);
      return Array.from({ length: chunks }, (_, chunkIndex) => {
        const currentOrder = order++;
        const startSeconds = round(sceneStart + chunkIndex * chunkDuration);
        const endSeconds = round(chunkIndex === chunks - 1 ? sceneEnd : sceneStart + (chunkIndex + 1) * chunkDuration);
        const baseId = scene.scene_id ?? `legacy-visual-${String(currentOrder + 1).padStart(3, "0")}`;
        return {
          id: `${baseId}-${String(chunkIndex + 1).padStart(2, "0")}`,
          narrationBeatId: scene.narration_beat_id ?? `${baseId}-narration-${String(chunkIndex + 1).padStart(2, "0")}`,
          order: currentOrder,
          narration,
          onScreenText: onScreenText.length ? onScreenText : [narration],
          visualIntent: {
            layout,
            description: `兼容旧分镜：${scene.scene_layout ?? "通用布局"}`,
            emphasis: onScreenText,
            motion: "reveal"
          },
          layout,
          motion: "reveal",
          startSeconds,
          endSeconds,
          transition: currentOrder === 0 ? "fade" : "cut"
        } satisfies TimedVisualBeat;
      });
    });
}

function legacyToLayout(layout: string | undefined, order: number): VisualLayout {
  const purpose = legacyLayoutPurpose[layout ?? ""];
  if (purpose === "hook") return "title";
  if (purpose === "quote") return "source-card";
  if (purpose === "comparison") return "comparison";
  if (purpose === "timeline") return "timeline";
  if (purpose === "process") return "flow";
  if (purpose === "evidence") return "data";
  if (purpose === "takeaway") return "conclusion";
  return order === 0 ? "title" : "data";
}

function durationOf(beat: Pick<TimedVisualBeat, "startSeconds" | "endSeconds">) {
  return round(beat.endSeconds - beat.startSeconds);
}

function cleanText(value: unknown) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

function cleanList(values: string[]) {
  return values.map(cleanText).filter(Boolean);
}

function round(value: number) {
  return Math.round(value * 1_000) / 1_000;
}
