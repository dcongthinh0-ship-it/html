import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { ProgressBar } from "../components/ProgressBar";
import { SubtitleRenderer, type SubtitleStyle } from "../components/SubtitleRenderer";
import {
  cleanText,
  endOf,
  firstClause,
  startOf,
  type LegacyExplainerScene,
  type TimedCaption,
  type TimedVisualBeat,
  type TimedVoiceBeat,
  type VisualLayout,
  type VisualMotion
} from "../contracts";
import { NarrativeBeatScene } from "../scenes/NarrativeBeatScene";
import { HookTitleScene } from "../scenes/HookTitleScene";

export type ExplainerScene = LegacyExplainerScene;

export interface TemplateProps {
  video?: { title: string; subtitle: string; durationSeconds: number };
  /** Legacy, chapter-timed data for projects made before the canonical timeline. */
  scenes?: ExplainerScene[];
  /** One visual input per narration beat. This is the preferred render input. */
  timedVisualBeats?: TimedVisualBeat[];
  timed_visual_beats?: TimedVisualBeat[];
  /** Measured voice beat timing; when supplied it rebases the matching visual beat. */
  timedBeats?: TimedVoiceBeat[];
  timed_beats?: TimedVoiceBeat[];
  /** The canonical, measured caption list. */
  captions?: TimedCaption[];
  timedCaptions?: TimedCaption[];
  timed_captions?: TimedCaption[];
  subtitleStyle?: SubtitleStyle;
}

/**
 * Replaces provisional script timing with measured voice timing without
 * touching the visual content. Matching is deliberately by NarrationBeat ID,
 * never by a proportional scale across unrelated scenes.
 */
export function resolveRenderableVisualBeats(
  beats: TimedVisualBeat[] = [],
  voiceBeats: TimedVoiceBeat[] = []
): TimedVisualBeat[] {
  const byNarrationBeat = new Map<string, TimedVoiceBeat>();
  for (const voiceBeat of voiceBeats) {
    byNarrationBeat.set(voiceBeat.beatId ?? voiceBeat.id, voiceBeat);
  }
  return beats
    .map((beat) => {
      const voiceBeat = byNarrationBeat.get(beat.narrationBeatId);
      if (!voiceBeat || endOf(voiceBeat) <= startOf(voiceBeat)) return beat;
      return { ...beat, startSeconds: startOf(voiceBeat), endSeconds: endOf(voiceBeat) };
    })
    .filter((beat) => beat.endSeconds > beat.startSeconds)
    .sort((a, b) => a.startSeconds - b.startSeconds || a.order - b.order);
}

export function getActiveVisualBeat(beats: TimedVisualBeat[], currentSeconds: number): TimedVisualBeat | undefined {
  return beats.find((beat, index) => currentSeconds >= beat.startSeconds && (currentSeconds < beat.endSeconds || (index === beats.length - 1 && currentSeconds <= beat.endSeconds)));
}

export const TechExplainerLandscapeTemplate = ({
  video = { title: "外网热门内容横版全动画解读", subtitle: "中文原创科技讲解", durationSeconds: 300 },
  scenes = [],
  timedVisualBeats,
  timed_visual_beats,
  timedBeats,
  timed_beats,
  captions,
  timedCaptions,
  timed_captions,
  subtitleStyle
}: TemplateProps) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const seconds = frame / fps;
  const canonicalVisuals = timedVisualBeats ?? timed_visual_beats ?? [];
  const visualBeats = resolveRenderableVisualBeats(canonicalVisuals.length ? canonicalVisuals : legacyScenesToVisualBeats(scenes), timedBeats ?? timed_beats ?? []);
  const activeBeat = getActiveVisualBeat(visualBeats, seconds);
  const activeElapsed = activeBeat ? Math.max(0, seconds - activeBeat.startSeconds) : 0;
  const activeDuration = activeBeat ? Math.max(0.1, activeBeat.endSeconds - activeBeat.startSeconds) : 1;
  const canonicalCaptions = captions ?? timedCaptions ?? timed_captions ?? [];

  return (
    <AbsoluteFill style={{ background: "#efe7da", color: "#111827", fontFamily: "Avenir Next, PingFang SC, sans-serif" }}>
      <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, #e7ded0 0%, #f8f2e9 44%, #eee4d7 100%)" }} />
      <div style={{ position: "absolute", inset: "64px 92px 148px", border: "1px solid rgba(255,255,255,.52)", borderRadius: 34, opacity: 0.78 }} />
      {activeBeat ? (
        <NarrativeBeatScene beat={activeBeat} elapsedSeconds={activeElapsed} durationSeconds={activeDuration} />
      ) : (
        <HookTitleScene title={video.title} subtitle={video.subtitle} />
      )}
      <ProgressBar progress={Math.min(1, seconds / Math.max(video.durationSeconds, 1))} />
      <SubtitleRenderer
        captions={canonicalCaptions}
        currentSeconds={seconds}
        text={activeBeat?.narration ?? ""}
        elapsedSeconds={activeElapsed}
        durationSeconds={activeDuration}
        style={subtitleStyle}
      />
    </AbsoluteFill>
  );
};

function legacyScenesToVisualBeats(scenes: ExplainerScene[]): TimedVisualBeat[] {
  return scenes
    .filter((scene) => Number(scene.end_time) > Number(scene.start_time))
    .map((scene, order) => {
      const layout = legacyLayout(scene.scene_layout, order);
      const narration = cleanText(scene.voiceover) || cleanText(scene.on_screen_text?.join("，")) || "画面说明";
      const onScreenText = (scene.on_screen_text ?? []).map(cleanText).filter(Boolean);
      const motion = motionFor(layout);
      return {
        id: scene.scene_id,
        narrationBeatId: scene.narration_beat_id ?? scene.scene_id,
        order,
        narration,
        onScreenText: onScreenText.length ? onScreenText : [firstClause(narration, 28)],
        visualIntent: { layout, description: "兼容旧项目分镜", emphasis: onScreenText.slice(1), motion },
        layout,
        motion,
        startSeconds: Number(scene.start_time),
        endSeconds: Number(scene.end_time),
        transition: order === 0 ? "fade" : "cut"
      } satisfies TimedVisualBeat;
    });
}

function legacyLayout(layout: string, order: number): VisualLayout {
  const mappings: Record<string, VisualLayout> = {
    "fullscreen-title": "title",
    "quote-card": "source-card",
    comparison: "comparison",
    timeline: "timeline",
    flowchart: "flow",
    dashboard: "data",
    "split-left-text-right-visual": "checklist",
    conclusion: "conclusion"
  };
  return mappings[layout] ?? (order === 0 ? "title" : "data");
}

function motionFor(layout: VisualLayout): VisualMotion {
  if (layout === "comparison") return "compare";
  if (layout === "timeline" || layout === "flow" || layout === "checklist") return "sequence";
  if (layout === "data" || layout === "source-card") return "highlight";
  return "reveal";
}
