"use client";

// Who else is on the canvas (docs/optimize-plan.md O4): their avatars in the top bar, their cursors with their names
// at canvas scale, and the mark on an email someone is changing.

import { useSyncExternalStore } from "react";
import type { Peer } from "@/lib/collab/client";
import { toScreen, type Camera } from "@/lib/canvas/view";
import type { CursorStore } from "./useCollab";

/** Each person's color, from the brand's tokens. */
const COLORS = [
  "var(--color-sky)",
  "var(--color-lilac)",
  "var(--color-clay)",
  "var(--color-rose)",
  "var(--color-sage)",
  "var(--color-violet)",
];
export const colorOf = (p: Pick<Peer, "color">) =>
  COLORS[Math.abs(p.color) % COLORS.length]!;
const MAX_AVATARS = 5;
/** How far above the email its name chip sits, as the Tia chip does. */
const CHIP_ABOVE = 34;
const initial = (name: string) => (name.trim()[0] ?? "?").toUpperCase();

/** The others here, one avatar each (one per person, however many tabs). */
export function Avatars({ peers }: { peers: Peer[] }) {
  const people = [...new Map(peers.map((p) => [p.user, p])).values()];
  if (!people.length) return null;
  const shown = people.slice(0, MAX_AVATARS);
  return (
    <span
      aria-label={`Also here: ${people.map((p) => p.name).join(", ")}`}
      className="flex items-center"
    >
      {shown.map((p) => (
        <span
          key={p.user}
          title={p.name}
          className="-ml-1.5 grid size-7 shrink-0 place-items-center rounded-full text-[12px] font-semibold text-white shadow-[0_0_0_2px_var(--color-card)] first:ml-0"
          style={{ background: colorOf(p) }}
        >
          {initial(p.name)}
        </span>
      ))}
      {people.length > shown.length ? (
        <span className="-ml-1.5 grid size-7 place-items-center rounded-full bg-paper-deep text-[11.5px] font-medium text-ink shadow-[0_0_0_2px_var(--color-card)]">
          +{people.length - shown.length}
        </span>
      ) : null}
    </span>
  );
}

/** The others' pointers, placed by the camera. */
export function Cursors({
  store,
  peers,
  camera,
}: {
  store: CursorStore;
  peers: Peer[];
  camera: Camera;
}) {
  const map = useSyncExternalStore(store.subscribe, store.get, store.get);
  return (
    <>
      {peers.map((p) => {
        const at = map[p.id];
        if (!at) return null;
        const s = toScreen(camera, at.x, at.y);
        return (
          <span
            key={p.id}
            aria-hidden="true"
            className="pointer-events-none absolute z-[6] flex items-start gap-1 transition-transform duration-[80ms] ease-out motion-reduce:transition-none"
            style={{
              left: 0,
              top: 0,
              transform: `translate(${s.x}px, ${s.y}px)`,
            }}
          >
            <svg
              width="14"
              height="16"
              viewBox="0 0 14 16"
              className="shrink-0"
              style={{ color: colorOf(p) }}
            >
              <path
                d="M1 1 L13 8 L7.5 9 L5 15 Z"
                fill="currentColor"
                stroke="var(--color-card)"
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
            </svg>
            <span
              className="mt-3 rounded-full px-2 py-0.5 text-[11.5px] font-medium whitespace-nowrap text-white"
              style={{ background: colorOf(p) }}
            >
              {p.name}
            </span>
          </span>
        );
      })}
    </>
  );
}

/** The mark on an email someone else is changing: their color around it and their name over its corner. */
export function HeldMark({
  by,
  left,
  top,
  width,
  height,
}: {
  by: Peer;
  left: number;
  top: number;
  width: number;
  height: number;
}) {
  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute"
        style={{
          left,
          top,
          width,
          height,
          boxShadow: `0 0 0 2px ${colorOf(by)}`,
        }}
      />
      <span
        className="pointer-events-none absolute rounded-full px-2.5 py-0.5 text-[12px] font-medium whitespace-nowrap text-white"
        style={{
          left: left + width,
          top: top - CHIP_ABOVE,
          transform: "translateX(-100%)",
          background: colorOf(by),
        }}
      >
        {by.name} is editing
      </span>
    </>
  );
}
