import { DEFAULT_VIDEO_SPEC } from "@hot-explainer/shared";

/**
 * The renderer deliberately receives a small, JSON-only visual contract.  It
 * is the bridge between the narrative agent and Remotion: a visual beat is
 * always traceable to one spoken narration beat and therefore cannot silently
 * drift onto an unrelated chapter timer.
 */
export const VISUAL_LAYOUTS = [
  "title",
  "source-card",
  "comparison",
  "timeline",
  "flow",
  "data",
  "checklist",
  "conclusion"
] as const;

export const VISUAL_MOTIONS = ["reveal", "compare", "sequence", "highlight", "none"] as const;

export type VisualLayout = (typeof VISUAL_LAYOUTS)[number];
export type VisualMotion = (typeof VISUAL_MOTIONS)[number];

export interface VisualIntentInput {
  layout?: VisualLayout | string;
  description?: string;
  emphasis?: string[];
  motion?: VisualMotion | string;
}

/** Structural compatibility with the shared NarrationBeat contract. */
export interface NarrationBeatInput {
  id: string;
  order?: number;
  narration: string;
  onScreenText?: string[];
  visualIntent?: VisualIntentInput | string;
  estimatedDurationSeconds?: number;
  /** Real voice timing (available after synthesis). */
  start?: number;
  end?: number;
  startSeconds?: number;
  endSeconds?: number;
}

export interface NarrativeTimelineInput {
  title?: string;
  targetDurationSeconds?: number;
  estimatedDurationSeconds?: number;
  beats: NarrationBeatInput[];
}

export interface TimedVisualIntent {
  layout: VisualLayout;
  description: string;
  emphasis: string[];
  motion: VisualMotion;
}

export interface TimedVisualBeat {
  id: string;
  narrationBeatId: string;
  order: number;
  narration: string;
  onScreenText: string[];
  visualIntent: TimedVisualIntent;
  layout: VisualLayout;
  motion: VisualMotion;
  startSeconds: number;
  endSeconds: number;
  transition: "cut" | "fade" | "slide" | "scale";
}

interface LegacyChapter {
  chapter_id: string;
  title: string;
  duration: number;
  voiceover: string;
  key_points: string[];
}

export interface StoryboardInput {
  title?: string;
  timeline?: NarrativeTimelineInput;
  narrativeTimeline?: NarrativeTimelineInput;
  narrative_timeline?: NarrativeTimelineInput;
  beats?: NarrationBeatInput[];
  chapters?: LegacyChapter[];
}

type StoryboardScene = {
  scene_id: string;
  narration_beat_id: string;
  start_time: number;
  end_time: number;
  voiceover: string;
  visual_type: string;
  animation_type: string;
  on_screen_text: string[];
  key_points: string[];
  layout: string;
  scene_layout: string;
  remotion_component: string;
  motion_canvas_scene: null;
  transition: "cut" | "fade" | "slide" | "scale";
  bgm_mood: string;
  sfx: string[];
  assets_needed: string[];
};

const layoutCycle: VisualLayout[] = ["source-card", "data", "comparison", "flow", "timeline", "checklist", "conclusion"];

const layoutToLegacy: Record<VisualLayout, { sceneLayout: string; component: string }> = {
  title: { sceneLayout: "fullscreen-title", component: "HookTitleScene" },
  "source-card": { sceneLayout: "quote-card", component: "QuoteCardScene" },
  comparison: { sceneLayout: "comparison", component: "ComparisonTableScene" },
  timeline: { sceneLayout: "timeline", component: "TimelineScene" },
  flow: { sceneLayout: "flowchart", component: "FlowchartScene" },
  data: { sceneLayout: "dashboard", component: "DashboardScene" },
  checklist: { sceneLayout: "split-left-text-right-visual", component: "SplitLayoutScene" },
  conclusion: { sceneLayout: "conclusion", component: "ConclusionScene" }
};

const layoutAliases: Record<string, VisualLayout> = {
  "fullscreen-title": "title",
  title: "title",
  hook: "title",
  "quote-card": "source-card",
  quote: "source-card",
  source: "source-card",
  "source-card": "source-card",
  comparison: "comparison",
  compare: "comparison",
  timeline: "timeline",
  flow: "flow",
  flowchart: "flow",
  process: "flow",
  data: "data",
  dashboard: "data",
  scorecard: "data",
  checklist: "checklist",
  product: "checklist",
  conclusion: "conclusion",
  takeaway: "conclusion"
};

const motionAliases: Record<string, VisualMotion> = {
  reveal: "reveal",
  compare: "compare",
  sequence: "sequence",
  highlight: "highlight",
  none: "none"
};

/**
 * Builds the canonical visual input. New callers should pass the shared
 * NarrativeTimeline in `timeline`; legacy chapter input remains supported only
 * so existing saved projects can still open.
 */
export function generateStoryboard(input: StoryboardInput) {
  const timeline = getNarrativeTimeline(input);
  const narrationBeats = timeline?.beats?.length ? timeline.beats : narrationBeatsFromLegacyChapters(input.chapters ?? []);
  const timedVisualBeats = buildTimedVisualBeats(narrationBeats);
  const durationSeconds = Math.max(
    0,
    timedVisualBeats.at(-1)?.endSeconds ?? 0,
    timeline?.estimatedDurationSeconds ?? 0
  );
  const scenes = timedVisualBeats.map(toLegacyScene);
  const title = input.title ?? timeline?.title ?? "中文原创横版全动画解读";

  return {
    json: {
      video: {
        ...DEFAULT_VIDEO_SPEC,
        duration_seconds: durationSeconds
      },
      narrationBeatIds: narrationBeats.map((beat) => beat.id),
      timedVisualBeats,
      scenes
    },
    markdown: `# Storyboard\n\n${timedVisualBeats.map((beat) => `## ${beat.id} · ${beat.startSeconds}s-${beat.endSeconds}s\n- Narration beat: ${beat.narrationBeatId}\n- Layout: ${beat.layout}\n- Motion: ${beat.motion}\n- Intent: ${beat.visualIntent.description}\n- Text: ${beat.onScreenText.join(" / ")}`).join("\n\n")}`,
    title
  };
}

/** Converts shared narration beats into one-to-one, short visual beats. */
export function buildTimedVisualBeats(beats: NarrationBeatInput[]): TimedVisualBeat[] {
  let cursor = 0;
  let previousLayout: VisualLayout | undefined;
  const ids = new Set<string>();

  return beats.map((beat, index) => {
    const id = cleanText(beat.id) || `beat-${String(index + 1).padStart(3, "0")}`;
    if (ids.has(id)) throw new Error(`Duplicate narration beat id: ${id}`);
    ids.add(id);

    const narration = cleanText(beat.narration);
    if (!narration) throw new Error(`Narration beat ${id} is missing narration.`);

    const timing = resolveTiming(beat, cursor);
    cursor = timing.endSeconds;
    const intent = normalizeVisualIntent(beat.visualIntent, narration, beat.onScreenText, index, previousLayout, timing.endSeconds - timing.startSeconds);
    previousLayout = intent.layout;
    const onScreenText = normalizeScreenText(beat.onScreenText, narration, intent.emphasis);

    return {
      id: `visual-${id}`,
      narrationBeatId: id,
      order: Number.isInteger(beat.order) ? Number(beat.order) : index,
      narration,
      onScreenText,
      visualIntent: intent,
      layout: intent.layout,
      motion: intent.motion,
      startSeconds: timing.startSeconds,
      endSeconds: timing.endSeconds,
      transition: index === 0 ? "fade" : transitionFor(intent.layout, intent.motion)
    };
  });
}

function getNarrativeTimeline(input: StoryboardInput): NarrativeTimelineInput | undefined {
  if (input.timeline?.beats?.length) return input.timeline;
  if (input.narrativeTimeline?.beats?.length) return input.narrativeTimeline;
  if (input.narrative_timeline?.beats?.length) return input.narrative_timeline;
  if (input.beats?.length) return { title: input.title, beats: input.beats };
  return undefined;
}

function resolveTiming(beat: NarrationBeatInput, cursor: number) {
  const explicitStart = finite(beat.startSeconds) ?? finite(beat.start);
  const explicitEnd = finite(beat.endSeconds) ?? finite(beat.end);
  const startSeconds = roundSeconds(explicitStart ?? cursor);
  const durationSeconds = explicitEnd !== undefined
    ? explicitEnd - startSeconds
    : finite(beat.estimatedDurationSeconds) ?? estimateNarrationDuration(beat.narration);
  const endSeconds = roundSeconds(startSeconds + durationSeconds);

  if (startSeconds < cursor - 0.001) {
    throw new Error(`Narration beat ${beat.id} overlaps the preceding beat.`);
  }
  if (durationSeconds <= 0) {
    throw new Error(`Narration beat ${beat.id} has invalid timing.`);
  }
  // Script-stage estimates must establish a watchable 3–8s rhythm. Measured
  // neural-voice timing may vary slightly; preserve that truth and let the
  // downstream visual QA report it instead of inventing a fake rescale.
  if (explicitEnd === undefined && (durationSeconds < 3 || durationSeconds > 8)) {
    throw new Error(`Narration beat ${beat.id} must be 3–8 seconds for a content-driven visual beat; received ${roundSeconds(durationSeconds)}s.`);
  }
  return { startSeconds, endSeconds };
}

function normalizeVisualIntent(
  source: NarrationBeatInput["visualIntent"],
  narration: string,
  sourceText: string[] | undefined,
  index: number,
  previousLayout: VisualLayout | undefined,
  durationSeconds: number
): TimedVisualIntent {
  const raw = typeof source === "string" ? { description: source } : source ?? {};
  const requested = raw.layout ? layoutAliases[String(raw.layout).toLowerCase()] : undefined;
  let layout = requested ?? (index === 0 ? "title" : layoutCycle[(index - 1) % layoutCycle.length]!);
  if (layout === previousLayout) {
    layout = layoutCycle.find((candidate) => candidate !== previousLayout) ?? "data";
  }
  const emphasis = cleanList(raw.emphasis ?? sourceText ?? []).slice(0, 5);
  const description = cleanText(raw.description) || `用${layoutLabel(layout)}呈现“${firstClause(narration, 26)}”`;
  const requestedMotion = motionAliases[String(raw.motion ?? defaultMotion(layout)).toLowerCase()] ?? defaultMotion(layout);
  // A measured voice track can outlast the script estimate. In that case a
  // deliberately static card becomes a dead visual interval, so promote it to
  // one calm progressive reveal rather than a repeated blink or fake rescale.
  const motion = requestedMotion === "none" && durationSeconds > 6 ? "reveal" : requestedMotion;
  return { layout, description, emphasis, motion };
}

function narrationBeatsFromLegacyChapters(chapters: LegacyChapter[]): NarrationBeatInput[] {
  let order = 0;
  return chapters.flatMap((chapter) => {
    const pieces = splitNarration(chapter.voiceover);
    return pieces.map((narration, pieceIndex) => ({
      id: `${chapter.chapter_id || "chapter"}-${String(pieceIndex + 1).padStart(2, "0")}`,
      order: order++,
      narration,
      onScreenText: pieceIndex === 0 ? [chapter.title, ...cleanList(chapter.key_points)] : cleanList(chapter.key_points),
      visualIntent: {
        layout: order === 1 ? "title" : undefined,
        description: `将“${chapter.title}”拆为可观看的短节拍`,
        emphasis: cleanList(chapter.key_points),
        motion: "reveal"
      },
      estimatedDurationSeconds: estimateNarrationDuration(narration)
    }));
  });
}

function splitNarration(text: string): string[] {
  const clauses = cleanText(text)
    .split(/(?<=[。！？!?；;])/)
    .map(cleanText)
    .filter(Boolean);
  const chunks: string[] = [];
  let current = "";
  for (const clause of clauses.length ? clauses : [cleanText(text)]) {
    if (current && rawNarrationDuration(`${current}${clause}`) > 8) {
      chunks.push(current);
      current = clause;
    } else {
      current += clause;
    }
  }
  if (current) chunks.push(current);
  return chunks.flatMap((chunk) => {
    if (rawNarrationDuration(chunk) <= 8) return [chunk];
    const parts: string[] = [];
    for (let index = 0; index < chunk.length; index += 28) parts.push(chunk.slice(index, index + 28));
    return parts;
  });
}

function toLegacyScene(beat: TimedVisualBeat): StoryboardScene {
  const legacy = layoutToLegacy[beat.layout];
  return {
    scene_id: beat.id,
    narration_beat_id: beat.narrationBeatId,
    start_time: beat.startSeconds,
    end_time: beat.endSeconds,
    voiceover: beat.narration,
    visual_type: beat.layout,
    animation_type: beat.motion,
    on_screen_text: beat.onScreenText,
    key_points: beat.visualIntent.emphasis,
    layout: "landscape-safe-area",
    scene_layout: legacy.sceneLayout,
    remotion_component: legacy.component,
    motion_canvas_scene: null,
    transition: beat.transition,
    bgm_mood: "shortform_clean_pulse",
    sfx: beat.motion === "none" ? [] : ["soft-whoosh", "subtle-pop"],
    assets_needed: assetsFor(beat.layout)
  };
}

function normalizeScreenText(source: string[] | undefined, narration: string, emphasis: string[]) {
  const values = cleanList(source ?? []);
  if (values.length) return values.slice(0, 6);
  if (emphasis.length) return [firstClause(narration, 30), ...emphasis.slice(0, 4)];
  return [firstClause(narration, 30)];
}

function transitionFor(layout: VisualLayout, motion: VisualMotion): TimedVisualBeat["transition"] {
  if (layout === "comparison" || motion === "compare") return "scale";
  if (layout === "flow" || layout === "timeline" || motion === "sequence") return "slide";
  return "cut";
}

function defaultMotion(layout: VisualLayout): VisualMotion {
  if (layout === "comparison") return "compare";
  if (layout === "flow" || layout === "timeline" || layout === "checklist") return "sequence";
  if (layout === "data" || layout === "source-card") return "highlight";
  return "reveal";
}

function estimateNarrationDuration(value: string) {
  // ~4.5 Chinese characters per second, then constrain the script writer to a
  // watchable 3–8 second visual rhythm.
  return roundSeconds(Math.max(3, Math.min(8, rawNarrationDuration(value))));
}

function rawNarrationDuration(value: string) {
  return cleanText(value).length / 4.5;
}

function assetsFor(layout: VisualLayout): string[] {
  const common = ["soft-cream-background", "large-bottom-caption"];
  if (layout === "source-card") return [...common, "source-marker", "quote-card"];
  if (layout === "comparison") return [...common, "comparison-cards", "difference-marker"];
  if (layout === "timeline" || layout === "flow") return [...common, "sequence-nodes", "connector-line"];
  if (layout === "data") return [...common, "score-cards", "data-bars"];
  return [...common, "layered-cards", "minimal-icons"];
}

function layoutLabel(layout: VisualLayout) {
  return ({ title: "开场标题", "source-card": "来源卡", comparison: "对比卡", timeline: "时间线", flow: "流程图", data: "数据卡", checklist: "清单", conclusion: "结论卡" })[layout];
}

function firstClause(value: string, maxLength = 32) {
  const normalized = cleanText(value);
  const clause = normalized.split(/[。！？!?；;]/, 1)[0]?.trim() || normalized;
  return clause.length <= maxLength ? clause : `${clause.slice(0, Math.max(1, maxLength - 1))}…`;
}

function cleanList(values: string[]) {
  return values.map(cleanText).filter(Boolean);
}

function cleanText(value: unknown) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

function finite(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

function roundSeconds(value: number) {
  return Math.round(value * 1_000) / 1_000;
}
