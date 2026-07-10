import React from "react";
import { Composition } from "remotion";
import { TechExplainerLandscapeTemplate, type TemplateProps } from "./templates/TechExplainerLandscapeTemplate";

export const RemotionRoot = () => {
  return (
    <Composition
      id="TechExplainerLandscapeTemplate"
      component={TechExplainerLandscapeTemplate}
      durationInFrames={9000}
      calculateMetadata={({ props }) => ({
        durationInFrames: Math.max(1, Math.ceil((((props as TemplateProps).video?.durationSeconds) ?? 300) * 30))
      })}
      fps={30}
      width={1920}
      height={1080}
      defaultProps={{
        video: { title: "外网热门内容横版全动画解读", subtitle: "中文原创科技讲解", durationSeconds: 300 },
        scenes: []
      }}
    />
  );
};

export default RemotionRoot;
