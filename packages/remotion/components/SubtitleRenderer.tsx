import React from "react";
import { cleanText, endOf, startOf, type TimedCaption } from "../contracts";

export interface SubtitleStyle {
  maxChars?: number;
  fontSize?: number;
  color?: string;
  background?: string;
}

/**
 * Returns the only caption allowed to appear at a given production second.
 * Canonical captions come from the measured voice timeline; this function never
 * redistributes copy across a visual scene.
 */
export function getActiveCaption(captions: TimedCaption[], currentSeconds: number): TimedCaption | undefined {
  const valid = captions.filter((caption) => cleanText(caption.text) && endOf(caption) > startOf(caption));
  return valid.find((caption, index) => {
    const start = startOf(caption);
    const end = endOf(caption);
    return currentSeconds >= start && (currentSeconds < end || (index === valid.length - 1 && currentSeconds <= end));
  });
}

const splitLegacySubtitle = (text: string) => {
  const pieces = cleanText(text)
    .split(/(?<=[。！？!?])|(?<=，)|(?<=,)/)
    .map((part) => part.replace(/[，,。！？!?]$/, "").trim())
    .filter(Boolean);
  return pieces.length ? pieces : cleanText(text) ? [cleanText(text)] : [];
};

export const SubtitleRenderer = ({
  captions = [],
  currentSeconds,
  // Deprecated compatibility fields for projects created before canonical
  // captions existed. New renders should always provide captions/currentSeconds.
  text = "",
  elapsedSeconds = 0,
  durationSeconds = 1,
  style
}: {
  captions?: TimedCaption[];
  currentSeconds?: number;
  text?: string;
  elapsedSeconds?: number;
  durationSeconds?: number;
  style?: SubtitleStyle;
}) => {
  const usesCanonicalTimeline = captions.length > 0 && currentSeconds !== undefined;
  const canonical = usesCanonicalTimeline ? getActiveCaption(captions, currentSeconds) : undefined;
  const legacyPieces = splitLegacySubtitle(text);
  const legacyIndex = Math.min(legacyPieces.length - 1, Math.floor((elapsedSeconds / Math.max(durationSeconds, 1)) * legacyPieces.length));
  // Do not hard-slice canonical text: the voice director has already split it
  // at meaningful Chinese punctuation and owns its timing.
  const sentence = usesCanonicalTimeline ? cleanText(canonical?.text) : legacyPieces[legacyIndex] ?? "";
  if (!sentence) return null;

  return (
    <div style={{ position: "absolute", left: 220, right: 220, bottom: 78, textAlign: "center", zIndex: 20 }}>
      <span
        style={{
          display: "inline-block",
          maxWidth: "100%",
          padding: "12px 24px",
          borderRadius: 18,
          background: style?.background ?? "rgba(255,250,241,.82)",
          fontSize: style?.fontSize ?? 44,
          lineHeight: 1.28,
          color: style?.color ?? "#111827",
          fontWeight: 900,
          textShadow: "0 3px 0 rgba(255,255,255,.64)",
          boxShadow: "0 12px 32px rgba(52,39,22,.12)"
        }}
      >
        {sentence}
      </span>
    </div>
  );
};
