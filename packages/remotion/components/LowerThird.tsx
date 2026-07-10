import React from "react";

export const LowerThird = ({ label }: { label: string }) => (
  <div style={{ position: "absolute", left: 120, bottom: 140, padding: "14px 22px", borderRadius: 14, background: "rgba(255,255,255,.1)", backdropFilter: "blur(18px)", fontSize: 28 }}>
    {label}
  </div>
);
