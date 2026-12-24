"use client";

// What the canvas draws over the email being edited (docs/email-canvas-b2.md sections 2 and 7): a 1 px outline and a
// kind tag on the element under the pointer; on the picked one a 2 px outline, its tag, its padding as a soft green
// tint with the numbers, and the element bar (Select parent, Move up, Move down, Duplicate, Delete). Since the
// Framer-level editor (docs/email-editor-framer.md): handles that drag its padding (green) and margin (butter), the
// lines between columns, the distances to what's under the pointer while Alt is held, and an outline on every part
// when several are picked. Boxes are in the email's own pixels and drawn on the screen layer, so lines keep their thickness at every zoom.

import { toScreen, type Camera } from "@/lib/canvas/view";
import type { Line } from "@/lib/canvas/measure";
import type { Box, Zone } from "@/lib/design/email/pick";
import { ArrowDown, ArrowUp, Copy, CornerDownLeft, Grip, Trash } from "../../../Icons";
import { AiMark } from "../../Ai";

type Rect = { x: number; y: number; w: number; h: number };
export type OverlayActions = { chat?: () => void; parent?: () => void; up?: () => void; down?: () => void; duplicate?: () => void; remove?: () => void };

type Side = "top" | "right" | "bottom" | "left";
type Edges = Record<Side, number>;
export type SpaceKind = "padding" | "margin";
export type SpaceHandles = {
  padding: Edges;
  margin: Edges | null;
  /** The box the padding is inside, when it isn't the whole pick (a button in its cell). */
  inner?: Box;
  /** What's being dragged, for its number. */
  active: { kind: SpaceKind; side: Side } | null;
  onDrag: (kind: SpaceKind, side: Side, e: React.PointerEvent) => void;
};
export type ColumnLines = { lines: { i: number; box: Box; left: number; right: number }[]; active: number | null; onDrag: (i: number, e: React.PointerEvent) => void };

export function Overlay({
  many,
  space,
  cols,
  lines,
  c,
  at,
  hover,
  picked,
  pad,
  actions,
  onGrip,
  image,
}: {
  c: Camera;
  at: Rect;
  /** Every picked part when there are several; `picked` is then the box round them all. */
  many?: { id: string; box: Box }[];
  space?: SpaceHandles | null;
  cols?: ColumnLines | null;
  /** Distances while Alt is held. */
  lines?: Line[] | null;
  hover: { box: Box; tag: string } | null;
  picked: { id: string; box: Box; tag: string } | null;
  pad: Zone[];
  actions: OverlayActions | null;
  /** A press on the grip left of the picked element starts dragging it (B4). */
  onGrip?: (e: React.PointerEvent) => void;
  /** A picked picture: its own box, the width while resizing, and a press on a corner (B4). */
  image?: { box: Box; tag: { w: number; snapped: "column" | "own" | null } | null; onCorner: (corner: "tl" | "tr" | "bl" | "br", e: React.PointerEvent) => void };
}) {
  const z = c.z;
  const place = (b: Box) => {
    const a = toScreen(c, at.x + b.x, at.y + b.y);
    return { left: a.x, top: a.y, width: b.w * z, height: b.h * z };
  };
  return (
    <>
      {hover ? (
        <>
          <div data-canvas-hover="" aria-hidden="true" className="absolute shadow-[0_0_0_1px_var(--color-signal)]" style={place(hover.box)} />
          {z >= 0.3 ? <Tag box={place(hover.box)} text={hover.tag} soft inside={hover.box.y * z < 26} /> : null}
        </>
      ) : null}
      {many?.map((m) => (
        <div key={m.id} data-canvas-many={m.id} aria-hidden="true" className="absolute bg-signal/8 shadow-[0_0_0_1.5px_var(--color-signal)]" style={place(m.box)} />
      ))}
      {picked ? (
        <>
          {pad.map((p) => {
            const s = place(p);
            return (
              <div key={p.side} aria-hidden="true" className="absolute flex items-center justify-center bg-signal/12 text-[12px] font-medium text-signal-text tabular-nums" style={s}>
                {Math.min(s.width, s.height) >= 14 ? p.value : null}
              </div>
            );
          })}
          {space?.margin ? <Margins box={place(picked.box)} z={z} m={space.margin} /> : null}
          <div data-canvas-pick={picked.id} aria-hidden="true" className={`absolute ${many?.length ? "shadow-[0_0_0_1px_var(--color-signal)]" : "shadow-[0_0_0_2px_var(--color-signal)]"}`} style={place(picked.box)} />
          {space ? <Handles box={place(picked.box)} inner={place(space.inner ?? picked.box)} z={z} space={space} /> : null}
          {picked.tag ? <Tag box={place(picked.box)} text={picked.tag} inside={picked.box.y * z < 26} /> : null}
          {actions ? <Bar box={place(picked.box)} actions={actions} below={picked.box.y * z < 48} /> : null}
          {image
            ? (() => {
                const b = place(image.box);
                const corners = [
                  ["tl", b.left, b.top, "nwse-resize", "top left"],
                  ["tr", b.left + b.width, b.top, "nesw-resize", "top right"],
                  ["bl", b.left, b.top + b.height, "nesw-resize", "bottom left"],
                  ["br", b.left + b.width, b.top + b.height, "nwse-resize", "bottom right"],
                ] as const;
                return (
                  <>
                    {corners.map(([k, x, y, cursor, words]) => (
                      <span
                        key={k}
                        data-canvas-ui=""
                        data-handle={k}
                        role="separator"
                        aria-label={`Resize from the ${words} corner`}
                        onPointerDown={(e) => {
                          if (e.button !== 0) return;
                          e.stopPropagation();
                          e.preventDefault();
                          image.onCorner(k, e);
                        }}
                        className="pointer-events-auto absolute z-[3] size-2.5 rounded-[2px] bg-card shadow-[0_0_0_1.5px_var(--color-signal)] before:absolute before:-inset-2 before:content-['']"
                        style={{ left: x - 5, top: y - 5, cursor }}
                      />
                    ))}
                    {image.tag ? (
                      <span data-width-tag="" className="absolute rounded-sm bg-signal px-1.5 py-px text-[12px] leading-[18px] font-medium whitespace-nowrap text-white tabular-nums" style={{ left: b.left + b.width / 2, top: b.top - 24, transform: "translateX(-50%)" }}>
                        {image.tag.w} px{image.tag.snapped === "column" ? " · Column width" : image.tag.snapped === "own" ? " · Own size" : ""}
                      </span>
                    ) : null}
                  </>
                );
              })()
            : null}
          {onGrip ? (
            <button
              type="button"
              data-canvas-ui=""
              aria-label={`Drag ${picked.tag}`}
              title="Drag to move"
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.stopPropagation();
                e.preventDefault();
                onGrip(e);
              }}
              className="pointer-events-auto absolute flex h-7 w-4 cursor-grab items-center justify-center rounded-full bg-card text-muted shadow-chip hover:text-ink"
              style={{ left: place(picked.box).left - 22, top: place(picked.box).top }}
            >
              <Grip size={11} />
            </button>
          ) : null}
        </>
      ) : null}
      {cols?.lines.map((l) => {
        const b = place(l.box);
        const on = cols.active === l.i;
        return (
          <span
            key={l.i}
            data-canvas-ui=""
            data-column-line={l.i}
            role="separator"
            aria-orientation="vertical"
            aria-label={`Column widths, ${l.left}% and ${l.right}%`}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.stopPropagation();
              e.preventDefault();
              cols.onDrag(l.i, e);
            }}
            className="group pointer-events-auto absolute flex w-3 cursor-col-resize touch-none justify-center"
            style={{ left: b.left + b.width / 2 - 6, top: b.top, height: b.height }}
          >
            <span className={`w-0.5 rounded-full transition-colors duration-[140ms] motion-reduce:transition-none ${on ? "bg-signal" : "bg-signal/40 group-hover:bg-signal"}`} />
            <span className={`absolute top-1/2 h-6 w-1.5 -translate-y-1/2 rounded-full bg-signal shadow-[0_0_0_1.5px_var(--color-card)]`} />
            {on ? (
              <span className="absolute -top-6 left-1/2 flex -translate-x-1/2 gap-1 rounded-sm bg-signal px-1.5 text-[12px] leading-5 font-medium whitespace-nowrap text-white tabular-nums">
                {l.left}% · {l.right}%
              </span>
            ) : null}
          </span>
        );
      })}
      {lines?.map((l, i) => {
        const b = place({ x: l.x, y: l.y, w: l.axis === "x" ? l.length : 0, h: l.axis === "y" ? l.length : 0 });
        return (
          <span key={i} data-distance={Math.round(l.length)} aria-hidden="true" className="absolute z-10 flex items-center justify-center bg-rose" style={l.axis === "x" ? { left: b.left, top: b.top, width: b.width, height: 1 } : { left: b.left, top: b.top, width: 1, height: b.height }}>
            <span className="absolute rounded-sm bg-rose px-1 text-[12px] leading-[18px] font-medium text-white tabular-nums">{Math.round(l.length)}</span>
          </span>
        );
      })}
    </>
  );
}

type Spot = { left: number; top: number; width: number; height: number };

/** The space outside a picked block, tinted, with its numbers where there's room. */
function Margins({ box, z, m }: { box: Spot; z: number; m: Edges }) {
  const t = Math.max(0, m.top) * z;
  const r = Math.max(0, m.right) * z;
  const b = Math.max(0, m.bottom) * z;
  const l = Math.max(0, m.left) * z;
  const zones: [Side, React.CSSProperties, number][] = [
    ["top", { left: box.left - l, top: box.top - t, width: box.width + l + r, height: t }, t],
    ["bottom", { left: box.left - l, top: box.top + box.height, width: box.width + l + r, height: b }, b],
    ["left", { left: box.left - l, top: box.top, width: l, height: box.height }, l],
    ["right", { left: box.left + box.width, top: box.top, width: r, height: box.height }, r],
  ];
  return (
    <>
      {zones.map(([side, style, size]) =>
        size > 0 ? (
          <div key={side} aria-hidden="true" className="absolute flex items-center justify-center bg-butter/12 text-[12px] font-medium text-butter tabular-nums" style={style}>
            {size >= 14 ? Math.round(m[side]) : null}
          </div>
        ) : null,
      )}
    </>
  );
}

/** Small bars on the inner edge of the padding and the outer edge of the margin: drag one to change that side. */
function Handles({ box: outer, inner, z, space }: { box: Spot; inner: Spot; z: number; space: SpaceHandles }) {
  const make = (kind: SpaceKind, side: Side) => {
    const box = kind === "padding" ? inner : outer;
    const value = (kind === "padding" ? space.padding : space.margin!)[side];
    const across = side === "left" || side === "right";
    // The bar needs room along its side.
    if ((across ? box.height : box.width) < 28) return null;
    const on = space.active?.kind === kind && space.active.side === side;
    // Inside a low or narrow box the padding bars would sit on its words; they show once there's padding to drag.
    if (kind === "padding" && !on && (across ? box.width : box.height) < 40 && value * z < 6) return null;
    const off = Math.max(0, value) * z;
    const inward = kind === "padding" ? off + 4 : -(off + 4);
    const x = side === "left" ? box.left + inward : side === "right" ? box.left + box.width - inward : box.left + box.width / 2;
    const y = side === "top" ? box.top + inward : side === "bottom" ? box.top + box.height - inward : box.top + box.height / 2;
    return (
      <span
        key={`${kind}-${side}`}
        data-canvas-ui=""
        data-space={`${kind}-${side}`}
        role="separator"
        aria-orientation={across ? "vertical" : "horizontal"}
        aria-label={`${kind === "padding" ? "Padding" : "Margin"} ${side}, ${Math.round(value)} px`}
        title={`${kind === "padding" ? "Padding" : "Margin"} ${side}. Alt for both sides, Shift+Alt for all`}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          e.preventDefault();
          space.onDrag(kind, side, e);
        }}
        className={`group pointer-events-auto absolute z-[2] flex touch-none items-center justify-center ${across ? "h-7 w-2.5 cursor-ew-resize" : "h-2.5 w-7 cursor-ns-resize"}`}
        style={{ left: x, top: y, transform: "translate(-50%, -50%)" }}
      >
        <span className={`rounded-full shadow-[0_0_0_1.5px_var(--color-card)] transition-transform duration-[140ms] group-hover:scale-125 motion-reduce:transition-none ${across ? "h-4 w-1" : "h-1 w-4"} ${kind === "padding" ? "bg-signal" : "bg-butter"} ${on ? "scale-125" : ""}`} />
        {on ? <span className={`absolute rounded-sm px-1.5 text-[12px] leading-5 font-medium whitespace-nowrap text-white tabular-nums ${kind === "padding" ? "bg-signal" : "bg-butter"} ${across ? "top-full mt-1" : "left-full ml-1"}`}>{Math.round(value)} px</span> : null}
      </span>
    );
  };
  const sides: Side[] = ["top", "right", "bottom", "left"];
  return (
    <>
      {sides.map((s) => make("padding", s))}
      {space.margin ? sides.map((s) => make("margin", s)) : null}
    </>
  );
}

function Tag({ box, text, soft, inside }: { box: { left: number; top: number }; text: string; soft?: boolean; inside?: boolean }) {
  return (
    <span data-canvas-tag={soft ? "hover" : "pick"} className={`absolute rounded-sm px-1.5 py-px text-[12px] leading-[18px] font-medium whitespace-nowrap ${soft ? "bg-card text-signal-text shadow-chip" : "bg-signal text-white"}`} style={{ left: box.left + (inside ? 4 : 0), top: inside ? box.top + 4 : box.top - 22 }}>
      {text}
    </span>
  );
}

function Bar({ box, actions, below }: { box: { left: number; top: number; width: number; height: number }; actions: OverlayActions; below?: boolean }) {
  const btn = (label: string, run: (() => void) | undefined, icon: React.ReactNode, keys?: string) => (
    <button type="button" aria-label={label} title={keys ? `${label} (${keys})` : label} disabled={!run} onClick={run} className="flex size-7 items-center justify-center rounded-md text-body hover:bg-hover hover:text-ink disabled:pointer-events-none disabled:opacity-35">
      {icon}
    </button>
  );
  return (
    <div data-canvas-ui="" role="toolbar" aria-label="Element actions" className="pointer-events-auto absolute flex -translate-x-full items-center gap-0.5 rounded-lg bg-card p-0.5 shadow-float" style={{ left: box.left + box.width, top: below ? box.top + box.height + 6 : box.top - 36 }}>
      {actions.chat ? btn("Add to chat", actions.chat, <AiMark size={13} />, "⌘L") : null}
      {btn("Select parent", actions.parent, <CornerDownLeft size={13} className="rotate-90" />, "Esc")}
      {btn("Move up", actions.up, <ArrowUp size={13} />, "⌥⇧↑")}
      {btn("Move down", actions.down, <ArrowDown size={13} />, "⌥⇧↓")}
      {btn("Duplicate", actions.duplicate, <Copy size={13} />, "⌘D")}
      {btn("Delete", actions.remove, <Trash size={13} />, "⌫")}
    </div>
  );
}
