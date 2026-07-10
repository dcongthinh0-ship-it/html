import React from "react";

export interface SubtitleStyle {
  maxChars?: number;
  fontSize?: number;
  color?: string;
  background?: string;
}

const splitSubtitle = (text: string, maxChars = 28) => {
  const pieces = text
    .replace(/\s+/g, "")
    .split(/(?<=[。！？!?])|(?<=，)|(?<=,)/)
    .map((part) => part.replace(/[，,。！？!?]$/, "").trim())
    .filter(Boolean);
  return pieces.length ? pieces : [text.slice(0, maxChars)];
};

export const SubtitleRenderer = ({ text, elapsedSeconds = 0, durationSeconds = 1, style }: { text: string; elapsedSeconds?: number; durationSeconds?: number; style?: SubtitleStyle }) => {
  const maxChars = style?.maxChars ?? 28;
  const pieces = splitSubtitle(text, maxChars);
  const index = Math.min(pieces.length - 1, Math.floor((elapsedSeconds / Math.max(durationSeconds, 1)) * pieces.length));
  const sentence = pieces[index]?.slice(0, maxChars) ?? "";
  if (!sentence) return null;
  return (
    <div style={{ position: "absolute", left: 220, right: 220, bottom: 78, textAlign: "center" }}>
      <span
        style={{
          display: "inline-block",
          maxWidth: "100%",
          padding: "12px 24px",
          borderRadius: 18,
          background: style?.background ?? "rgba(255,250,241,.72)",
          fontSize: style?.fontSize ?? 44,
          lineHeight: 1.28,
          color: style?.color ?? "#111827",
          fontWeight: 900,
          textShadow: "0 3px 0 rgba(255,255,255,.64)"
        }}
      >
        {sentence}
      </span>
    </div>
  );
};
