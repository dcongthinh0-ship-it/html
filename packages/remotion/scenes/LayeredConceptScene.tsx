import React from "react";
import { interpolate, spring, useVideoConfig } from "remotion";

const accents = ["#2f74ff", "#8b2cff", "#f08a24", "#15926b"];

const trimText = (text: string, max = 24) => {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1)}...`;
};

export const LayeredConceptScene = ({ title, points, elapsedSeconds = 0, durationSeconds = 8 }: { title: string; points: string[]; elapsedSeconds?: number; durationSeconds?: number }) => {
  const { fps } = useVideoConfig();
  const frame = Math.max(0, Math.round(elapsedSeconds * fps));
  const beats = points.filter(Boolean).slice(0, 4);
  const activeIndex = Math.min(Math.max(beats.length - 1, 0), Math.floor((elapsedSeconds / Math.max(durationSeconds, 1)) * Math.max(beats.length, 1)));
  const activePoint = beats[activeIndex] ?? title;
  const cardScale = spring({ frame, fps, config: { damping: 18, stiffness: 94 } });
  const glowOpacity = interpolate(frame, [0, 24, 120], [0, 0.34, 0.2], { extrapolateRight: "clamp" });
  const chips = activePoint
    .split(/[，,、\/｜|]/)
    .map((chip) => chip.trim())
    .filter(Boolean)
    .slice(0, 3);

  return (
    <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "#111827" }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "linear-gradient(180deg, #e9e1d3 0%, #f7f1e8 42%, #eee5d8 100%)"
        }}
      />
      <div
        style={{
          position: "absolute",
          width: 880,
          height: 480,
          borderRadius: 999,
          background: "rgba(255,255,255,.58)",
          filter: "blur(70px)",
          opacity: glowOpacity
        }}
      />

      <div
        style={{
          width: 1240,
          minHeight: 650,
          padding: "48px 64px 58px",
          borderRadius: 32,
          background: "rgba(255, 252, 246, .86)",
          border: "1px solid rgba(255,255,255,.72)",
          boxShadow: "0 34px 90px rgba(75, 60, 35, .16), inset 0 1px 0 rgba(255,255,255,.8)",
          transform: `scale(${interpolate(cardScale, [0, 1], [0.96, 1])})`,
          position: "relative",
          overflow: "hidden"
        }}
      >
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 46 }}>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 10,
              padding: "12px 22px",
              borderRadius: 999,
              background: "#eaf3ff",
              border: "1px solid #cfe2ff",
              color: "#1f5fae",
              fontSize: 24,
              fontWeight: 800
            }}
          >
            <span style={{ width: 18, height: 18, borderRadius: 6, background: "#2f74ff", boxShadow: "0 0 0 5px rgba(47,116,255,.12)" }} />
            {trimText(title, 18)}
          </div>
        </div>

        <div style={{ position: "relative", height: 468 }}>
          <div
            style={{
              position: "absolute",
              left: 0,
              top: 16,
              width: 460,
              height: 420,
              borderRadius: 24,
              background: "rgba(255,255,255,.66)",
              border: "2px solid rgba(47,116,255,.22)",
              boxShadow: "0 22px 54px rgba(47,116,255,.10)",
              display: "grid",
              placeItems: "center",
              transform: `translateX(${interpolate(cardScale, [0, 1], [-34, 0])}px) scale(${interpolate(cardScale, [0, 1], [.94, 1])})`
            }}
          >
            <div style={{ textAlign: "center", width: "82%" }}>
              <div style={{ width: 118, height: 118, margin: "0 auto 30px", borderRadius: "50%", background: "rgba(255,255,255,.72)", boxShadow: "0 14px 36px rgba(80,65,40,.12)", display: "grid", placeItems: "center", color: accents[activeIndex % accents.length], fontSize: 62, fontWeight: 900 }}>
                {activeIndex + 1}
              </div>
              <div style={{ fontSize: 42, lineHeight: 1.12, fontWeight: 900, marginBottom: 22 }}>{trimText(activePoint, 12)}</div>
              <div style={{ display: "grid", gap: 14, justifyContent: "center" }}>
                {(chips.length ? chips : [activePoint]).map((chip, chipIndex) => {
                  const chipReveal = spring({ frame: Math.max(0, frame - chipIndex * 8 - 12), fps, config: { damping: 18, stiffness: 120 } });
                  return (
                    <div
                      key={`${chip}-${chipIndex}`}
                      style={{
                        minWidth: 174,
                        padding: "10px 22px",
                        borderRadius: 999,
                        background: "rgba(255,255,255,.88)",
                        border: "1px solid rgba(47,116,255,.18)",
                        color: accents[activeIndex % accents.length],
                        fontSize: 26,
                        fontWeight: 900,
                        opacity: chipReveal,
                        transform: `translateY(${interpolate(chipReveal, [0, 1], [14, 0])}px)`
                      }}
                    >
                      {trimText(chip, 9)}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div
            style={{
              position: "absolute",
              left: 512,
              right: 0,
              top: 38,
              bottom: 20,
              borderRadius: 26,
              background: "linear-gradient(135deg, rgba(255,255,255,.38), rgba(255,255,255,.12))",
              border: "1px solid rgba(226,216,202,.46)"
            }}
          />

          <div style={{ position: "absolute", left: 552, right: 34, top: 80, display: "grid", gap: 22 }}>
            {beats.map((row, index) => {
            const rowFrame = frame - index * 10;
            const reveal = spring({ frame: Math.max(0, rowFrame), fps, config: { damping: 16, stiffness: 110 } });
            const isActive = index === activeIndex;
            const isPast = index < activeIndex;
            const accent = accents[index % accents.length];

            return (
              <div
                key={`${row}-${index}`}
                style={{
                  height: 82,
                  display: "flex",
                  alignItems: "center",
                  gap: 22,
                  padding: "0 30px",
                  borderRadius: 18,
                  background: isActive ? "rgba(255,255,255,.94)" : "rgba(255,255,255,.45)",
                  border: isActive ? `2px solid ${accent}33` : "1px solid rgba(220,210,196,.62)",
                  boxShadow: isActive ? `0 18px 44px ${accent}22` : "0 10px 30px rgba(80,65,40,.06)",
                  opacity: isActive ? 1 : isPast ? 0.45 : 0.18,
                  filter: isActive ? "blur(0px)" : isPast ? "blur(.4px)" : "blur(2.6px)",
                  transform: `translateY(${interpolate(reveal, [0, 1], [22, 0])}px) scale(${isActive ? 1.02 : 1})`,
                  transformOrigin: "center",
                  transition: "filter 200ms ease"
                }}
              >
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 14,
                    display: "grid",
                    placeItems: "center",
                    background: `${accent}12`,
                    border: `1px solid ${accent}30`,
                    color: accent,
                    fontSize: 27,
                    fontWeight: 900
                  }}
                >
                  {index + 1}
                </div>
                <div style={{ fontSize: isActive ? 32 : 26, fontWeight: isActive ? 900 : 800, color: isActive ? accent : "#8a7f70" }}>
                  {trimText(row, 20)}
                </div>
              </div>
            );
          })}
          </div>
        </div>
      </div>
    </div>
  );
};
