"use client";

// A skill's figure on screen: an empty 5:4 box until the browser draws it, so nothing shifts. It rests still and answers
// the pointer; `play` walks its tour on its own until a hand arrives.

import { useEffect, useRef } from "react";
import { create, type Figure } from "@/lib/hairline/mount";
import { loadFigure } from "./figures";

export function SkillFigure({
  slug,
  play = false,
  intensity,
  className = "",
  onRead,
}: {
  slug: string;
  play?: boolean;
  intensity?: number;
  className?: string;
  onRead?: (text: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const fig = useRef<Figure | null>(null);
  const read = useRef(onRead);
  useEffect(() => {
    read.current = onRead;
  });
  useEffect(() => {
    let gone = false;
    void loadFigure(slug).then((f) => {
      if (gone || !f || !box.current) return;
      fig.current = create(
        {
          id: slug,
          label: f.label,
          engine: f.mount,
          range: f.range,
          tour: f.tour,
        },
        box.current,
        { play, intensity, onRead: (t) => read.current?.(t) },
      );
    });
    return () => {
      gone = true;
      fig.current?.destroy();
      fig.current = null;
    };
    // The figure mounts once per skill; play and intensity reach it below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);
  useEffect(() => {
    fig.current?.update({ play, intensity });
  }, [play, intensity]);
  return (
    <div
      ref={box}
      className={`skill-figure aspect-[5/4] w-full ${className}`}
    />
  );
}
