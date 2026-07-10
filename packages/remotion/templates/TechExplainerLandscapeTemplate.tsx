import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { ProgressBar } from "../components/ProgressBar";
import { SubtitleRenderer, type SubtitleStyle } from "../components/SubtitleRenderer";
import { HookTitleScene } from "../scenes/HookTitleScene";
import { DashboardScene } from "../scenes/DashboardScene";
import { FlowchartScene } from "../scenes/FlowchartScene";
import { ConclusionScene } from "../scenes/ConclusionScene";
import { LayeredConceptScene } from "../scenes/LayeredConceptScene";

export interface ExplainerScene {
  scene_id: string;
  start_time: number;
  end_time: number;
  voiceover: string;
  scene_layout: string;
  on_screen_text: string[];
}

export interface TemplateProps {
  video?: { title: string; subtitle: string; durationSeconds: number };
  scenes?: ExplainerScene[];
  subtitleStyle?: SubtitleStyle;
}

export const TechExplainerLandscapeTemplate = ({ video = { title: "外网热门内容横版全动画解读", subtitle: "中文原创科技讲解", durationSeconds: 300 }, scenes = [], subtitleStyle }: TemplateProps) => {
  const frame = useCurrentFrame();
  const seconds = frame / 30;
  const activeScene = scenes.find((scene) => seconds >= scene.start_time && seconds < scene.end_time) ?? scenes[0];
  const sceneElapsed = activeScene ? Math.max(0, seconds - activeScene.start_time) : 0;
  const sceneDuration = activeScene ? Math.max(1, activeScene.end_time - activeScene.start_time) : 1;
  const opacity = interpolate(frame % 90, [0, 18, 72, 90], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  return (
    <AbsoluteFill style={{ background: "#efe7da", color: "#111827", fontFamily: "Avenir Next, PingFang SC, sans-serif" }}>
      <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, #e6ddcf 0%, #f8f2e9 42%, #eee4d7 100%)" }} />
      <div style={{ position: "absolute", inset: "64px 92px 148px", border: "1px solid rgba(255,255,255,.5)", borderRadius: 34, opacity: 0.78 }} />
      <div style={{ opacity, position: "relative", height: "100%" }}>
        {!activeScene && <HookTitleScene title={video.title} subtitle={video.subtitle} />}
        {activeScene?.scene_layout === "fullscreen-title" && <HookTitleScene title={activeScene.on_screen_text[0] ?? video.title} subtitle={video.subtitle} />}
        {activeScene?.scene_layout === "dashboard" && <LayeredConceptScene title={activeScene.on_screen_text[0]} points={activeScene.on_screen_text.slice(1)} elapsedSeconds={sceneElapsed} durationSeconds={sceneDuration} />}
        {activeScene?.scene_layout === "quote-card" && <LayeredConceptScene title={activeScene.on_screen_text[0]} points={activeScene.on_screen_text.slice(1)} elapsedSeconds={sceneElapsed} durationSeconds={sceneDuration} />}
        {activeScene?.scene_layout === "split-left-text-right-visual" && <DashboardScene title={activeScene.on_screen_text[0]} points={activeScene.on_screen_text.slice(1)} />}
        {activeScene?.scene_layout === "flowchart" && <FlowchartScene title={activeScene.on_screen_text[0]} nodes={activeScene.on_screen_text.slice(1)} />}
        {activeScene && !["fullscreen-title", "dashboard", "quote-card", "split-left-text-right-visual", "flowchart"].includes(activeScene.scene_layout) && <ConclusionScene title={activeScene.on_screen_text[0]} points={activeScene.on_screen_text.slice(1)} />}
      </div>
      <ProgressBar progress={Math.min(1, seconds / Math.max(video.durationSeconds, 1))} />
      <SubtitleRenderer text={activeScene?.voiceover ?? ""} elapsedSeconds={sceneElapsed} durationSeconds={sceneDuration} style={subtitleStyle} />
    </AbsoluteFill>
  );
};
