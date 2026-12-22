import React from "react";
import { Composition } from "remotion";
import { PointUpExplainer } from "./PointUpExplainer";

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="PointUpExplainer"
      component={PointUpExplainer}
      durationInFrames={1200}
      fps={30}
      width={1920}
      height={1080}
    />
  );
};
