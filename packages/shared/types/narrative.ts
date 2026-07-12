/** A source-backed fact or quotation used by a single narration beat. */
export interface NarrativeEvidence {
  sourceId: string;
  claim: string;
  excerpt?: string;
}

export type NarrativeVisualLayout =
  | "title"
  | "quote"
  | "comparison"
  | "timeline"
  | "flow"
  | "data"
  | "checklist"
  | "conclusion";

export type NarrativeMotion = "reveal" | "compare" | "sequence" | "highlight" | "none";

/** A content-led instruction for the visual director; it is deliberately not implementation code. */
export interface NarrativeVisualIntent {
  layout: NarrativeVisualLayout;
  description: string;
  emphasis: string[];
  motion: NarrativeMotion;
}

/**
 * The smallest publishable unit of an explainer: one spoken thought, its evidence,
 * its screen copy, and a visual job to perform while it is being spoken.
 */
export interface NarrationBeat {
  /** Stable, generated identifier such as `beat-001`. */
  id: string;
  order: number;
  narration: string;
  sourceIds: string[];
  evidence: NarrativeEvidence[];
  onScreenText: string[];
  visualIntent: NarrativeVisualIntent;
  estimatedDurationSeconds: number;
}

export interface NarrativePublication {
  /** `blocked` timelines may be previewed, but must never enter final voice/render delivery. */
  status: "ready" | "blocked";
  reasons: string[];
}

/**
 * The canonical pre-voice timeline. Voice synthesis later enriches this with actual
 * timestamps; visual and subtitle stages must begin from these same ordered beats.
 */
export interface NarrativeTimeline {
  schemaVersion: "1.0";
  mode: "llm" | "offline";
  publication: NarrativePublication;
  title: string;
  hook: string;
  targetDurationSeconds: number;
  estimatedDurationSeconds: number;
  beats: NarrationBeat[];
  fullScript: string;
}
