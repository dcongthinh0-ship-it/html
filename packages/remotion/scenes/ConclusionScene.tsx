import React from "react";

export const ConclusionScene = ({ title, points }: { title: string; points: string[] }) => (
  <div style={{ position: "absolute", inset: "118px 132px 160px", display: "grid", placeItems: "center", color: "#111827" }}>
    <div style={{ maxWidth: 1120, textAlign: "center" }}>
      <h2 style={{ fontSize: 76, lineHeight: 1.1, margin: 0 }}>{title}</h2>
      <div style={{ marginTop: 48, display: "flex", justifyContent: "center", gap: 18, flexWrap: "wrap" }}>
        {points.map((point) => (
          <span key={point} style={{ fontSize: 30, padding: "16px 24px", borderRadius: 999, background: "rgba(255,252,246,.86)", color: "#2f3745", border: "1px solid rgba(255,255,255,.72)", boxShadow: "0 14px 36px rgba(75,60,35,.09)" }}>{point}</span>
        ))}
      </div>
    </div>
  </div>
);
