import React from "react";
import { techDarkTheme } from "../themes/techDark";

export const ProgressBar = ({ progress }: { progress: number }) => (
  <div style={{ position: "absolute", left: 100, right: 100, bottom: 60, height: 6, background: "rgba(255,255,255,.08)", borderRadius: 999 }}>
    <div style={{ width: `${Math.round(progress * 100)}%`, height: "100%", background: techDarkTheme.accent, borderRadius: 999 }} />
  </div>
);
