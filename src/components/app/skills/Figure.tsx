"use client";

// A skill's figure (docs/tia-skills-plan.md Part 5.4), in the brand's own grays (.skill-figure in globals.css).

import { HairlineFigure } from "../Figure";
import { loadFigure } from "./figures";

export function SkillFigure({
  slug,
  className = "",
  ...rest
}: {
  slug: string;
  play?: boolean;
  intensity?: number;
  className?: string;
  onRead?: (text: string) => void;
}) {
  return (
    <HairlineFigure
      id={slug}
      load={() => loadFigure(slug)}
      className={`skill-figure ${className}`}
      {...rest}
    />
  );
}
