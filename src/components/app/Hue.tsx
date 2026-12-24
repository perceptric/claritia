"use client";

// Color by section (docs/brand.md): each sidebar item has a hue, shown on its icon tile in the sidebar, at the top of
// its pages and on its first screens. Hues never fill buttons, text or rows: black stays the one accent.

import { createContext, useContext } from "react";
import type { Hue } from "@/lib/nav";

/** The tile: the hue's wash behind its icon in the hue. Written out whole so Tailwind keeps every class. */
export const HUE_TILE: Record<Hue, string> = {
  lilac: "bg-lilac-wash text-lilac",
  pink: "bg-pink-wash text-pink",
  sky: "bg-sky-wash text-sky",
  teal: "bg-teal-wash text-teal",
  amber: "bg-amber-wash text-amber",
  indigo: "bg-indigo-wash text-indigo",
  sage: "bg-sage-wash text-sage",
  rose: "bg-rose-wash text-rose",
  orange: "bg-orange-wash text-orange",
  cyan: "bg-cyan-wash text-cyan",
  gray: "bg-chip text-body",
};
/** The icon alone in the hue, for items inside a section. */
export const HUE_TEXT: Record<Hue, string> = {
  lilac: "text-lilac",
  pink: "text-pink",
  sky: "text-sky",
  teal: "text-teal",
  amber: "text-amber",
  indigo: "text-indigo",
  sage: "text-sage",
  rose: "text-rose",
  orange: "text-orange",
  cyan: "text-cyan",
  gray: "text-muted",
};

const RADIUS_SHARE = 0.28;
const ICON_SHARE = 0.62;

/** An icon on its hue's tile, `size` px square. */
export function HueTile({ hue, size = 20, children, className = "" }: { hue: Hue; size?: number; children: React.ReactNode; className?: string }) {
  const icon = Math.round(size * ICON_SHARE);
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center ${HUE_TILE[hue]} ${className} [&_svg]:shrink-0`} style={{ width: size, height: size, borderRadius: Math.round(size * RADIUS_SHARE), ["--hue-icon" as string]: `${icon}px` }}>
      <span className="flex items-center justify-center [&_svg]:!size-[var(--hue-icon)]">{children}</span>
    </span>
  );
}

/** The open page's hue and icon, set by the app around each page; Page shows them beside its title. */
export type PageLook = { hue: Hue; icon: React.ReactNode; name?: string } | null;
const PageLookCtx = createContext<PageLook>(null);
export function PageLookProvider({ look, children }: { look: PageLook; children: React.ReactNode }) {
  return <PageLookCtx.Provider value={look}>{children}</PageLookCtx.Provider>;
}
export const usePageLook = () => useContext(PageLookCtx);

/** The wash behind a picture: the section's own, gray outside one. */
export const stageTint = (look: PageLook) => (look && look.hue !== "gray" ? `color-mix(in oklab, var(--color-${look.hue}-wash) var(--stage-tint), var(--color-card))` : "var(--color-paper-deep)");

/** A start screen's 32px icon box in the open page's hue (gray outside a section). */
export function HueBox({ children }: { children: React.ReactNode }) {
  return <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${HUE_TILE[usePageLook()?.hue ?? "gray"]}`}>{children}</span>;
}
