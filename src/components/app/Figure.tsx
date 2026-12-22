"use client";

// A Hairline figure on screen (src/lib/hairline): an empty 5:4 box until the browser draws it, so nothing shifts. It
// rests still and answers the pointer; `play` walks its tour on its own until a hand arrives. Tia's skills
// (skills/Figure.tsx) and the app's first screens (Drawing.tsx) both draw through it.

import { useEffect, useRef } from "react";
import { create, type Figure } from "@/lib/hairline/mount";
import type { SkillFigure } from "./skills/figures/types";

export type LoadFigure = () => Promise<SkillFigure | null>;

export function HairlineFigure({
  id,
  load,
  play = false,
  intensity,
  className = "",
  onRead,
}: {
  /** Names the figure; a new one draws in place of the old. */
  id: string;
  load: LoadFigure;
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
    load()
      .then((f) => {
        if (gone || !f || !box.current) return;
        fig.current = create(
          { id, label: f.label, engine: f.mount, range: f.range, tour: f.tour },
          box.current,
          { play, intensity, onRead: (t) => read.current?.(t) },
        );
      })
      // A figure that can't load leaves its box empty: the words beside it still say everything.
      .catch(() => {});
    return () => {
      gone = true;
      fig.current?.destroy();
      fig.current = null;
    };
    // The figure mounts once per id; play and intensity reach it below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  useEffect(() => {
    fig.current?.update({ play, intensity });
  }, [play, intensity]);
  return <div ref={box} className={`aspect-[5/4] w-full ${className}`} />;
}
