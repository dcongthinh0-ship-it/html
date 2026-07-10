import React from "react";

export const FlowchartScene = ({ title, nodes }: { title: string; nodes: string[] }) => (
  <div style={{ position: "absolute", inset: "118px 132px 160px", color: "#111827" }}>
    <h2 style={{ fontSize: 68, margin: 0 }}>{title}</h2>
    <div style={{ marginTop: 90, display: "grid", gridTemplateColumns: `repeat(${Math.max(nodes.length, 1)}, 1fr)`, gap: 24 }}>
      {nodes.map((node, index) => (
        <div key={node} style={{ minHeight: 260, padding: 30, borderRadius: 22, background: "rgba(255,252,246,.84)", border: "1px solid rgba(255,255,255,.7)", boxShadow: "0 18px 46px rgba(75,60,35,.10)" }}>
          <div style={{ fontSize: 28, color: index % 2 ? "#8b2cff" : "#2f74ff", fontWeight: 900 }}>Step {index + 1}</div>
          <div style={{ fontSize: 40, lineHeight: 1.2, marginTop: 30 }}>{node}</div>
        </div>
      ))}
    </div>
  </div>
);
