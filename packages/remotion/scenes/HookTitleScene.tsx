import React from "react";

export const HookTitleScene = ({ title, subtitle }: { title: string; subtitle: string }) => (
  <div style={{ position: "absolute", inset: "100px 130px 150px", display: "flex", flexDirection: "column", justifyContent: "center", color: "#111827" }}>
    <div style={{ display: "inline-flex", alignItems: "center", gap: 14, marginBottom: 36 }}>
      <span style={{ width: 58, height: 58, borderRadius: 18, display: "grid", placeItems: "center", background: "#2f74ff", color: "#fff", fontSize: 31, fontWeight: 900, boxShadow: "0 16px 36px rgba(47,116,255,.22)" }}>!</span>
      <span style={{ color: "#746b5f", fontSize: 30, fontWeight: 800 }}>先别急着下结论</span>
    </div>
    <h1 style={{ fontSize: 104, lineHeight: 1.02, maxWidth: 1360, margin: 0, letterSpacing: 0, fontWeight: 900 }}>{title}</h1>
    <p style={{ color: "#5f6673", fontSize: 36, marginTop: 30, maxWidth: 1080, lineHeight: 1.35, fontWeight: 700 }}>{subtitle}</p>
  </div>
);
