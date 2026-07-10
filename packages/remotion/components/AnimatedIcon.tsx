import React from "react";

export const AnimatedIcon = ({ label }: { label: string }) => (
  <div style={{ width: 88, height: 88, borderRadius: 24, display: "grid", placeItems: "center", background: "linear-gradient(135deg, #5db7ff, #8bd17c)", color: "#101214", fontWeight: 800, fontSize: 34 }}>
    {label.slice(0, 1)}
  </div>
);
