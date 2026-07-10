export function createRenderPlan(projectId: string, audioFile = "voice.aiff") {
  return {
    renderCommand: `npx remotion render packages/remotion/Root.tsx TechExplainerLandscapeTemplate storage/projects/${projectId}/render/preview.mp4 --props=storage/projects/${projectId}/animation/remotion-props.json`,
    ffmpegCommand: `ffmpeg -y -i storage/projects/${projectId}/render/preview.mp4 -i storage/projects/${projectId}/voice/${audioFile} -c:v libx264 -pix_fmt yuv420p -c:a aac -shortest storage/projects/${projectId}/render/final.mp4`
  };
}
