export type VisualLayout = "title" | "source-card" | "comparison" | "timeline" | "flow" | "data" | "checklist" | "conclusion";
export type VisualMotion = "reveal" | "compare" | "sequence" | "highlight" | "none";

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
  transition?: "cut" | "fade" | "slide" | "scale";
}

export interface TimedVoiceBeat {
  id: string;
  beatId?: string;
  text?: string;
  start?: number;
  end?: number;
  startSeconds?: number;
  endSeconds?: number;
}

export interface TimedCaption {
  id?: string;
  beatId?: string;
  text: string;
  start?: number;
  end?: number;
  startSeconds?: number;
  endSeconds?: number;
}

export interface LegacyExplainerScene {
  scene_id: string;
  narration_beat_id?: string;
  start_time: number;
  end_time: number;
  voiceover: string;
  scene_layout: string;
  on_screen_text: string[];
}

export function startOf(value: { start?: number; startSeconds?: number; start_time?: number }) {
  return numberOr(value.startSeconds, value.start, value.start_time, 0);
}

export function endOf(value: { end?: number; endSeconds?: number; end_time?: number }) {
  return numberOr(value.endSeconds, value.end, value.end_time, 0);
}

export function numberOr(...values: unknown[]) {
  for (const value of values) {
    const number = Number(value);
    if (Number.isFinite(number)) return number;
  }
  return 0;
}

export function cleanText(value: unknown) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

export function firstClause(value: string, maxLength = 32) {
  const normalized = cleanText(value);
  const clause = normalized.split(/[。！？!?；;]/, 1)[0]?.trim() || normalized;
  return clause.length <= maxLength ? clause : `${clause.slice(0, Math.max(1, maxLength - 1))}…`;
}
