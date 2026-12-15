"use client";

// A color picker for the newsletter's website (docs/v4-kd.md): a swatch that opens a small panel of colors and a box
// for any hex color. The colors are the owner's, for their own site, so they're data here, never the app's tokens.

import { useState } from "react";
import { isHex, SWATCHES } from "@/lib/newsletters/site";
import { X } from "../../../Icons";
import { Popover } from "../../FilterBar";
import { Input } from "../../ui";

const PANEL_WIDTH = 232;

export function ColorPick({ label, value, onChange }: { label: string; value: string | undefined; onChange: (v: string | undefined) => void }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [text, setText] = useState(value ?? "");
  const pick = (v: string | undefined) => {
    onChange(v);
    setText(v ?? "");
  };
  return (
    <div className="flex min-w-0 items-center gap-2">
      <button
        type="button"
        aria-label={`${label}: ${value ?? "theme color"}`}
        onClick={(e) => {
          const at = e.currentTarget;
          setAnchor((o) => (o ? null : at));
        }}
        className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md bg-card px-2.5 text-[13px] text-ink shadow-input hover:bg-paper focus-visible:shadow-focus focus-visible:outline-none"
      >
        <span className="size-5 shrink-0 rounded-sm shadow-chip" style={value ? { background: value } : undefined} data-empty={value ? undefined : "1"} />
        <span className="min-w-0 truncate">{label}</span>
        <span className="ml-auto shrink-0 font-mono text-[12px] text-muted">{value ?? "Theme"}</span>
      </button>
      {anchor ? (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} width={PANEL_WIDTH}>
          <div className="flex flex-col gap-3 p-3">
            <div className="grid grid-cols-6 gap-1.5">
              {SWATCHES.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={c}
                  aria-pressed={value === c}
                  onClick={() => pick(c)}
                  className={`size-7 rounded-sm shadow-chip focus-visible:shadow-focus focus-visible:outline-none ${value === c ? "ring-2 ring-signal ring-offset-1 ring-offset-card" : ""}`}
                  style={{ background: c }}
                />
              ))}
            </div>
            <div className="flex items-center gap-2">
              <Input
                value={text}
                aria-label={`${label} hex color`}
                placeholder="#1f8a5b"
                maxLength={7}
                className="font-mono"
                onChange={(e) => {
                  setText(e.target.value);
                  if (isHex(e.target.value)) onChange(e.target.value.toLowerCase());
                }}
              />
              <button type="button" aria-label="Use the theme's color" onClick={() => pick(undefined)} className="grid size-9 shrink-0 place-items-center rounded-sm text-muted shadow-chip hover:text-ink focus-visible:shadow-focus focus-visible:outline-none">
                <X size={13} />
              </button>
            </div>
          </div>
        </Popover>
      ) : null}
    </div>
  );
}
