export const DEFAULT_VIDEO_SPEC = {
  aspect_ratio: "16:9",
  orientation: "landscape",
  width: Number(process.env.DEFAULT_VIDEO_WIDTH ?? 1920),
  height: Number(process.env.DEFAULT_VIDEO_HEIGHT ?? 1080),
  fps: Number(process.env.DEFAULT_VIDEO_FPS ?? 30),
  format: "mp4",
  style: "landscape explainer"
} as const;

export const SCENE_LAYOUTS = [
  "fullscreen-title",
  "split-left-visual-right-text",
  "split-left-text-right-visual",
  "dashboard",
  "flowchart",
  "timeline",
  "comparison",
  "code-demo",
  "product-ui-mock",
  "data-chart",
  "quote-card",
  "conclusion"
] as const;
