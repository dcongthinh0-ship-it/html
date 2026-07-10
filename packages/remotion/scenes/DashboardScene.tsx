import React from "react";

export const DashboardScene = ({ title, points }: { title: string; points: string[] }) => (
  <div style={{ position: "absolute", inset: "118px 132px 160px", display: "grid", gridTemplateColumns: "1fr 1.12fr", gap: 52, alignItems: "center", color: "#111827" }}>
    <div>
      <h2 style={{ fontSize: 70, lineHeight: 1.08, margin: 0 }}>{title}</h2>
      <p style={{ fontSize: 30, color: "#71685d", lineHeight: 1.5, fontWeight: 700 }}>用动态图形把一句话拆成看得懂的关系。</p>
    </div>
    <div style={{ display: "grid", gap: 22 }}>
      {points.map((point, index) => (
        <div key={point} style={{ padding: 28, borderRadius: 20, background: "rgba(255,252,246,.84)", border: "1px solid rgba(255,255,255,.72)", boxShadow: "0 18px 46px rgba(75,60,35,.10)" }}>
          <strong style={{ color: index % 2 ? "#8b2cff" : "#2f74ff", fontSize: 24 }}>0{index + 1}</strong>
          <div style={{ fontSize: 34, marginTop: 10 }}>{point}</div>
        </div>
      ))}
    </div>
  </div>
);
