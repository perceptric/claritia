"use client";

// The detailed controls of the email editor's settings panel (docs/email-editor-framer.md): a slider track, the color
// picker with the brand's colors and the ones already in the email, the gradient editor and the shadow editor. They
// hold plain values; StyleSections.tsx and the canvas's Inspector write them.

import { useRef, useState } from "react";
import { fromHsva, hexOf, parseColor, sameColor, toHsva, writeColor, type Hsva } from "@/lib/design/color";
import { addStop, MAX_STOPS, removeStop, writeGradient, type Gradient } from "@/lib/design/gradient";
import { MAX_SHADOWS, SHADOW_PRESETS, type Shadow } from "@/lib/design/shadow";
import type { Variable } from "@/lib/design/model";
import { Pipette, Plus, Trash, X } from "../../Icons";
import { INPUT, Popover, Seg } from "../forms/controls";

/** What lies under a see-through color: a small checkerboard in the panel's own grays. */
const CHECKER = "repeating-conic-gradient(var(--color-line-strong) 0% 25%, var(--color-card) 0% 50%) 0 0 / 8px 8px";
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Follows a press until it lets go. `move` gets the pointer's place in the box, 0 to 1 each way. */
function track(ev: React.PointerEvent<HTMLElement>, move: (x: number, y: number) => void, done?: () => void) {
  if (ev.button !== 0) return;
  ev.preventDefault();
  const el = ev.currentTarget;
  el.focus({ preventScroll: true });
  const at = (m: { clientX: number; clientY: number }) => {
    const r = el.getBoundingClientRect();
    move(clamp01((m.clientX - r.left) / Math.max(1, r.width)), clamp01((m.clientY - r.top) / Math.max(1, r.height)));
  };
  at(ev);
  const on = (m: PointerEvent) => at(m);
  const up = () => {
    window.removeEventListener("pointermove", on);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", up);
    done?.();
  };
  window.addEventListener("pointermove", on);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);
}

/** A slider: `value` between 0 and `max`. The arrows move it a step, with Shift ten. */
export function Track({ label, value, max, step = 1, text, background, thumb, onChange }: { label: string; value: number; max: number; step?: number; text?: string; background?: string; thumb?: string; onChange: (v: number) => void }) {
  const set = (v: number) => onChange(Math.min(max, Math.max(0, Math.round(v / step) * step)));
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={+value.toFixed(2)}
      aria-valuetext={text}
      onPointerDown={(ev) => track(ev, (x) => set(x * max))}
      onKeyDown={(ev) => {
        const d = ev.key === "ArrowRight" || ev.key === "ArrowUp" ? 1 : ev.key === "ArrowLeft" || ev.key === "ArrowDown" ? -1 : 0;
        if (!d) return;
        ev.preventDefault();
        ev.stopPropagation();
        set(value + d * step * (ev.shiftKey ? 10 : 1));
      }}
      className="relative h-3 min-w-0 flex-1 cursor-pointer touch-none rounded-full shadow-outline outline-none focus-visible:shadow-focus"
      style={{ background: background ?? "var(--color-paper-deep)" }}
    >
      {background ? null : <span className="absolute inset-y-0 left-0 rounded-full bg-ink/20" style={{ width: `${(value / max) * 100}%` }} />}
      <span className="pointer-events-none absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-float" style={{ left: `calc(7px + (100% - 14px) * ${clamp01(value / max)})`, background: thumb ?? "var(--color-card)" }} />
    </div>
  );
}

/** A small square of a color, over the checkerboard. */
export const Chip = ({ color, className = "size-5" }: { color: string; className?: string }) => (
  <span className={`block shrink-0 overflow-hidden rounded-sm shadow-outline ${className}`} style={{ background: CHECKER }}>
    <span className="block size-full" style={{ background: color }} />
  </span>
);

type Dropper = { open: () => Promise<{ sRGBHex: string }> };

/**
 * Any color: a square of shades, hue, see-through, a hex, the screen's own colors where the browser can, then the
 * brand's colors and the ones in this email. `value` is a real color; `ref` the brand color in use, if any.
 */
export function ColorPicker({ value, inUse, vars, used, onPick }: { value: string; inUse?: string; vars: Variable[]; used: string[]; onPick: (v: string, merge: boolean) => void }) {
  const [hsva, setHsva] = useState<Hsva>(() => toHsva(parseColor(value) ?? { r: 0, g: 0, b: 0, a: 1 }));
  const [sent, setSent] = useState(value);
  const [draft, setDraft] = useState<string | null>(null);
  // Changed from outside (undo, a brand color): the square follows. Its own changes keep the hue on grays.
  if (value !== sent) {
    setSent(value);
    const c = parseColor(value);
    if (c && !sameColor(value, writeColor(fromHsva(hsva)))) setHsva(toHsva(c));
  }
  const go = (patch: Partial<Hsva>) => {
    // Dragging the shades of a see-through "none" gives a solid color.
    const next = { ...hsva, ...patch, ...(hsva.a === 0 && patch.a === undefined ? { a: 1 } : {}) };
    setHsva(next);
    const v = writeColor(fromHsva(next));
    setSent(v);
    onPick(v, true);
  };
  const solid = hexOf(fromHsva({ ...hsva, a: 1 }));
  const brand = vars.filter((v) => v.kind === "color");
  const others = used.filter((c, i) => parseColor(c) && used.findIndex((x) => sameColor(x, c)) === i && !brand.some((b) => sameColor(b.value, c))).slice(0, 14);
  const drop = typeof window !== "undefined" ? (window as unknown as { EyeDropper?: new () => Dropper }).EyeDropper : undefined;
  const typed = () => {
    if (draft === null) return;
    const c = parseColor(draft);
    setDraft(null);
    if (!c) return;
    const next = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.test(draft.trim()) ? { ...c, a: hsva.a || 1 } : c;
    setHsva(toHsva(next));
    const v = writeColor(next);
    setSent(v);
    onPick(v, false);
  };
  return (
    <div className="flex flex-col gap-2.5">
      <div
        role="slider"
        tabIndex={0}
        aria-label="Shade"
        aria-valuenow={Math.round(hsva.v * 100)}
        aria-valuetext={`Saturation ${Math.round(hsva.s * 100)}%, brightness ${Math.round(hsva.v * 100)}%`}
        onPointerDown={(ev) => track(ev, (x, y) => go({ s: x, v: 1 - y }))}
        onKeyDown={(ev) => {
          const by = ev.shiftKey ? 0.1 : 0.01;
          const d = { ArrowRight: { s: clamp01(hsva.s + by) }, ArrowLeft: { s: clamp01(hsva.s - by) }, ArrowUp: { v: clamp01(hsva.v + by) }, ArrowDown: { v: clamp01(hsva.v - by) } }[ev.key];
          if (!d) return;
          ev.preventDefault();
          go(d);
        }}
        className="relative h-[136px] w-full cursor-crosshair touch-none rounded-md shadow-outline outline-none focus-visible:shadow-focus"
        style={{ background: `linear-gradient(to top, black, transparent), linear-gradient(to right, white, hsl(${hsva.h} 100% 50%))` }}
      >
        <span className="pointer-events-none absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-float" style={{ left: `${hsva.s * 100}%`, top: `${(1 - hsva.v) * 100}%`, background: solid }} />
      </div>
      <div className="flex items-center gap-2.5">
        {drop ? (
          <button
            type="button"
            aria-label="Pick from the screen"
            title="Pick from the screen"
            onClick={() =>
              void new drop()
                .open()
                .then((r) => {
                  const c = parseColor(r.sRGBHex);
                  if (c) onPick(writeColor(c), false);
                })
                .catch(() => {})
            }
            className="flex size-7 shrink-0 items-center justify-center rounded-sm text-muted hover:bg-hover hover:text-ink"
          >
            <Pipette size={15} />
          </button>
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Track label="Hue" value={hsva.h} max={360} text={`${Math.round(hsva.h)}°`} onChange={(h) => go({ h })} thumb={`hsl(${hsva.h} 100% 50%)`} background="linear-gradient(to right, hsl(0 100% 50%), hsl(60 100% 50%), hsl(120 100% 50%), hsl(180 100% 50%), hsl(240 100% 50%), hsl(300 100% 50%), hsl(360 100% 50%))" />
          <Track label="See-through" value={Math.round(hsva.a * 100)} max={100} text={`${Math.round(hsva.a * 100)}%`} onChange={(a) => go({ a: a / 100 })} thumb={solid} background={`linear-gradient(to right, transparent, ${solid}), ${CHECKER}`} />
        </div>
      </div>
      <div className="flex items-center gap-1.5">
        <input
          aria-label="Hex"
          value={draft ?? (hsva.a === 0 ? "none" : solid)}
          onFocus={(ev) => ev.target.select()}
          onChange={(ev) => setDraft(ev.target.value)}
          onBlur={typed}
          onKeyDown={(ev) => ev.key === "Enter" && typed()}
          className={`${INPUT} flex-1 font-mono`}
        />
        <span className="w-12 text-right text-[12px] text-muted tabular-nums">{Math.round(hsva.a * 100)}%</span>
      </div>
      {brand.length ? <Swatches label="Brand" items={brand.map((v) => ({ key: v.id, name: v.name, color: v.value, on: inUse === `$${v.id}`, value: `$${v.id}` }))} onPick={(v) => onPick(v, false)} /> : null}
      {others.length ? <Swatches label="In this email" items={others.map((c) => ({ key: c, name: c, color: c, on: !inUse && sameColor(c, value), value: c }))} onPick={(v) => onPick(v, false)} /> : null}
    </div>
  );
}

function Swatches({ label, items, onPick }: { label: string; items: { key: string; name: string; color: string; on: boolean; value: string }[]; onPick: (v: string) => void }) {
  return (
    <div className="flex flex-col gap-1.5 border-t border-line pt-2">
      <span className="text-[12px] text-muted">{label}</span>
      <div className="flex flex-wrap gap-1.5">
        {items.map((i) => (
          <button key={i.key} type="button" aria-label={i.name} title={i.name} aria-pressed={i.on} onClick={() => onPick(i.value)} className={`rounded-sm p-0.5 ${i.on ? "shadow-picked" : "hover:shadow-outline"}`}>
            <Chip color={i.color} />
          </button>
        ))}
      </div>
    </div>
  );
}

/** A color's box: its chip, its name or hex, and how see-through it is. Opens the picker. */
export function ColorButton({ label, value, name, inUse, quiet = false, vars, used, onPick }: { label: string; value: string; name?: string; inUse?: string; quiet?: boolean; vars: Variable[]; used: string[]; onPick: (v: string, merge: boolean) => void }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const c = parseColor(value);
  return (
    <>
      <button ref={btn} type="button" aria-label={`${label} color`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex h-7 min-w-0 flex-1 items-center gap-2 rounded-md bg-card pr-2 pl-1 text-left text-[13px] shadow-input hover:shadow-input-hover">
        <Chip color={value || "transparent"} />
        <span className={`min-w-0 flex-1 truncate ${name ? "font-medium text-lilac" : quiet ? "text-muted" : "text-ink"} ${name ? "" : "uppercase tabular-nums"}`} title={name ?? value}>
          {name ?? (!c || c.a === 0 ? <span className="normal-case">None</span> : hexOf(c))}
        </span>
        {c && c.a > 0 && c.a < 1 ? <span className="shrink-0 text-[12px] text-muted tabular-nums">{Math.round(c.a * 100)}%</span> : null}
      </button>
      <Popover anchor={btn} open={open} onClose={() => setOpen(false)} label={`${label} color`} width={252}>
        <ColorPicker value={value} inUse={inUse} vars={vars} used={used} onPick={onPick} />
      </Popover>
    </>
  );
}

/** Two to four colors along a bar: click the bar for a new one, drag to move, the color box below changes the picked one. */
export function GradientEditor({ value, vars, used, onChange }: { value: Gradient; vars: Variable[]; used: string[]; onChange: (g: Gradient, merge: boolean) => void }) {
  const [on, setOn] = useState(0);
  const at = Math.min(on, value.stops.length - 1);
  const stop = value.stops[at]!;
  const bar = useRef<HTMLDivElement>(null);
  const plain = (v: string) => (v.startsWith("$") ? (vars.find((x) => `$${x.id}` === v)?.value ?? v) : v);
  const put = (patch: Partial<Gradient["stops"][number]>, merge: boolean) => onChange({ ...value, stops: value.stops.map((s, i) => (i === at ? { ...s, ...patch } : s)) }, merge);
  const shown = writeGradient({ ...value, kind: "linear", angle: 90 });
  const dragStop = (ev: React.PointerEvent, i: number) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    ev.stopPropagation();
    setOn(i);
    const r = bar.current!.getBoundingClientRect();
    let moved = false;
    const start = ev.clientX;
    const move = (m: PointerEvent) => {
      if (!moved && Math.abs(m.clientX - start) < 3) return;
      moved = true;
      const p = Math.round(clamp01((m.clientX - r.left) / r.width) * 100);
      onChange({ ...value, stops: value.stops.map((s, k) => (k === i ? { ...s, at: p } : s)) }, true);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="px-1.5 pb-2">
        <div
          ref={bar}
          title={value.stops.length < MAX_STOPS ? "Click to add a color" : undefined}
          onPointerDown={(ev) => {
            if (ev.button !== 0 || value.stops.length >= MAX_STOPS) return;
            const r = ev.currentTarget.getBoundingClientRect();
            onChange(addStop(value, clamp01((ev.clientX - r.left) / r.width) * 100), false);
            setOn(value.stops.length);
          }}
          className="relative h-6 rounded-sm shadow-outline"
          style={{ background: `${shown}, ${CHECKER}` }}
        >
          {value.stops.map((s, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Color ${i + 1}, at ${s.at}%`}
              aria-pressed={i === at}
              onPointerDown={(ev) => dragStop(ev, i)}
              onKeyDown={(ev) => {
                const d = ev.key === "ArrowRight" ? 1 : ev.key === "ArrowLeft" ? -1 : 0;
                if (d) {
                  ev.preventDefault();
                  onChange({ ...value, stops: value.stops.map((x, k) => (k === i ? { ...x, at: Math.min(100, Math.max(0, x.at + d * (ev.shiftKey ? 10 : 1))) } : x)) }, true);
                } else if ((ev.key === "Delete" || ev.key === "Backspace") && value.stops.length > 2) {
                  ev.preventDefault();
                  ev.stopPropagation();
                  onChange(removeStop(value, i), false);
                  setOn(0);
                }
              }}
              onFocus={() => setOn(i)}
              className={`absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize touch-none rounded-full border-2 border-white shadow-float outline-none focus-visible:shadow-focus ${i === at ? "z-10 scale-125" : ""}`}
              style={{ left: `${s.at}%`, background: plain(s.color) }}
            />
          ))}
        </div>
      </div>
      <div className="flex items-center gap-1.5">
        <ColorButton key={at} label={`Color ${at + 1}`} value={plain(stop.color)} vars={vars} used={used} onPick={(v, m) => put({ color: plain(v) }, m)} />
        <button type="button" aria-label="Remove this color" title="Remove this color" disabled={value.stops.length <= 2} onClick={() => (onChange(removeStop(value, at), false), setOn(0))} className="flex size-7 shrink-0 items-center justify-center rounded-sm text-muted hover:bg-hover hover:text-ink disabled:opacity-40">
          <Trash size={13} />
        </button>
      </div>
      <div className="flex items-center gap-1.5">
        <Seg<Gradient["kind"]> label="Gradient" value={value.kind} options={[{ value: "linear", label: "Straight" }, { value: "radial", label: "Round" }]} onChange={(kind) => onChange({ ...value, kind }, false)} />
        {value.kind === "linear" ? <Angle value={value.angle} onChange={(angle) => onChange({ ...value, angle }, true)} /> : null}
      </div>
    </div>
  );
}

/** A dial with its degrees: drag round it, or type. */
function Angle({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const v = Math.round(value) % 360;
  return (
    <span className="flex h-7 w-[84px] shrink-0 items-center gap-1.5 rounded-md bg-card pr-2 pl-1 shadow-input">
      <span
        role="slider"
        tabIndex={0}
        aria-label="Angle"
        aria-valuemin={0}
        aria-valuemax={359}
        aria-valuenow={v}
        onPointerDown={(ev) =>
          track(ev, (x, y) => {
            const deg = (Math.atan2(y - 0.5, x - 0.5) * 180) / Math.PI + 90;
            onChange((Math.round(deg / 5) * 5 + 360) % 360);
          })
        }
        onKeyDown={(ev) => {
          const d = ev.key === "ArrowUp" || ev.key === "ArrowRight" ? 1 : ev.key === "ArrowDown" || ev.key === "ArrowLeft" ? -1 : 0;
          if (!d) return;
          ev.preventDefault();
          onChange((v + d * (ev.shiftKey ? 15 : 1) + 360) % 360);
        }}
        className="relative size-5 shrink-0 cursor-pointer touch-none rounded-full bg-paper-deep shadow-outline outline-none focus-visible:shadow-focus"
      >
        <span className="absolute inset-0" style={{ transform: `rotate(${v}deg)` }}>
          <span className="absolute top-[2px] left-1/2 size-1.5 -translate-x-1/2 rounded-full bg-ink" />
        </span>
      </span>
      <input
        aria-label="Angle in degrees"
        value={draft ?? `${v}°`}
        onFocus={(ev) => ev.target.select()}
        onChange={(ev) => setDraft(ev.target.value)}
        onBlur={() => {
          const n = parseFloat(draft ?? "");
          if (Number.isFinite(n)) onChange(((Math.round(n) % 360) + 360) % 360);
          setDraft(null);
        }}
        onKeyDown={(ev) => ev.key === "Enter" && ev.currentTarget.blur()}
        className="w-full min-w-0 bg-transparent text-[13px] text-ink tabular-nums outline-none"
      />
    </span>
  );
}

/** Up to two shadows: a ready one to start, then its place, blur, spread and color. */
export function ShadowEditor({ value, vars, used, onChange }: { value: Shadow[]; vars: Variable[]; used: string[]; onChange: (s: Shadow[], merge: boolean) => void }) {
  const put = (i: number, patch: Partial<Shadow>, merge = true) => onChange(value.map((s, k) => (k === i ? { ...s, ...patch } : s)), merge);
  const plain = (v: string) => (v.startsWith("$") ? (vars.find((x) => `$${x.id}` === v)?.value ?? v) : v);
  const same = (a: Shadow[], b: Shadow[]) => JSON.stringify(a) === JSON.stringify(b);
  const slide = (i: number, label: string, key: "x" | "y" | "blur" | "spread", min: number, max: number) => {
    const n = value[i]![key];
    return (
      <div key={key} className="grid items-center gap-2" style={{ gridTemplateColumns: "48px minmax(0,1fr) 32px" }}>
        <span className="text-[12px] text-muted">{label}</span>
        <Track label={label} value={n - min} max={max - min} text={`${n}px`} onChange={(v) => put(i, { [key]: Math.round(v + min) })} />
        <span className="text-right text-[12px] text-ink tabular-nums">{n}</span>
      </div>
    );
  };
  return (
    <div className="flex flex-col gap-2.5">
      <div role="radiogroup" aria-label="Shadow" className="flex h-7 items-center gap-0.5 rounded-sm bg-paper-deep p-0.5">
        {[{ name: "None", shadows: [] as Shadow[] }, ...SHADOW_PRESETS].map((p) => (
          <button key={p.name} type="button" role="radio" aria-checked={same(value, p.shadows)} onClick={() => onChange(p.shadows, false)} className={`h-6 min-w-0 flex-1 rounded-sm text-[12px] font-medium ${same(value, p.shadows) ? "bg-tile text-ink shadow-tile" : "text-muted hover:text-ink"}`}>
            {p.name}
          </button>
        ))}
      </div>
      {value.map((s, i) => (
        <div key={i} className="flex flex-col gap-2 rounded-md bg-paper-deep p-2">
          <div className="flex items-center gap-1.5">
            <ColorButton label={`Shadow ${i + 1}`} value={plain(s.color)} vars={vars} used={used} onPick={(v, m) => put(i, { color: plain(v) }, m)} />
            <button type="button" aria-label="Remove this shadow" title="Remove this shadow" onClick={() => onChange(value.filter((_, k) => k !== i), false)} className="flex size-7 shrink-0 items-center justify-center rounded-sm text-muted hover:bg-hover hover:text-ink">
              <X size={12} />
            </button>
          </div>
          <div className="flex h-7">
            <Seg<string> label="Side" value={s.inset ? "in" : "out"} options={[{ value: "out", label: "Outside" }, { value: "in", label: "Inside" }]} onChange={(v) => put(i, { inset: v === "in" }, false)} />
          </div>
          {slide(i, "Across", "x", -40, 40)}
          {slide(i, "Down", "y", -40, 40)}
          {slide(i, "Blur", "blur", 0, 80)}
          {slide(i, "Spread", "spread", -20, 40)}
        </div>
      ))}
      {value.length && value.length < MAX_SHADOWS ? (
        <button type="button" onClick={() => onChange([...value, { inset: false, x: 0, y: 1, blur: 2, spread: 0, color: "rgba(0, 0, 0, 0.1)" }], false)} className="flex items-center gap-1 self-start rounded-sm px-1.5 py-1 text-[12px] font-medium text-muted hover:bg-hover hover:text-ink">
          <Plus size={12} />
          Another shadow
        </button>
      ) : null}
    </div>
  );
}
