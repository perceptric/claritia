"use client";

// What the Forms section's pages share: the card's picture, the fonts of every style, one page or multi-page, the
// workspace's brands, and what to refresh once a form is made.

import { useEffect, useMemo, useState } from "react";
import { cardCss, cardHtml, CARD_FONTS } from "@/lib/forms/gallery/card";
import { pickPages } from "@/lib/forms/gallery/pagesPick";
import type { PagesMode } from "@/lib/forms/gallery/pages";
import { fontsUrl } from "@/lib/forms/gallery/themes";
import type { FormTemplate } from "@/lib/forms/gallery/types";
import { invalidate, Segmented, type ViewProps } from "../ui";

/** Every style's fonts and the cards' rules, once, so each card shows its style. */
export function CardStyles() {
  useEffect(() => {
    const href = fontsUrl(CARD_FONTS);
    if (document.querySelector(`link[href="${href}"]`)) return;
    const l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = href;
    document.head.appendChild(l);
  }, []);
  return <style>{cardCss()}</style>;
}

/** A form's picture (src/lib/forms/gallery/card.ts), the same in every gallery. Its words are escaped where it's made. */
export function FormThumb({ t, className = "border-b border-line" }: { t: FormTemplate; className?: string }) {
  const html = useMemo(() => ({ __html: cardHtml(t) }), [t]);
  return <span className={`keep-light block ${className}`} dangerouslySetInnerHTML={html} />;
}

const PAGES_OPTIONS: { value: PagesMode; label: string }[] = [
  { value: "one", label: "One page" },
  { value: "multi", label: "Multi-page" },
];

/** One page or multi-page, over the cards and beside an open form. The pick stays on this computer. */
export const PagesSwitch = ({ value, onChange }: { value: PagesMode; onChange: (m: PagesMode) => void }) => <Segmented<PagesMode> size="sm" value={value} options={PAGES_OPTIONS} onChange={(m) => (pickPages(m), onChange(m))} label="Pages" />;

/** A workspace brand a form can wear: the ones read from a site, with the stylesheet the Studio uses. */
export type BrandKit = { id: string; name: string; studio_css: string | null; logo_url: string | null };
const MOST_KITS = 6;

export function useBrandKits(sb: ViewProps["sb"], ws: string) {
  const [kits, setKits] = useState<BrandKit[]>([]);
  useEffect(() => {
    let live = true;
    sb.from("brand_kits")
      .select("id, name, studio_css, logo_url, source_url, notes")
      .eq("workspace_id", ws)
      .order("created_at")
      .then(({ data }) => {
        const rows = (data ?? []) as (BrandKit & { source_url: string | null; notes: string[] | null })[];
        if (live) setKits(rows.filter((k) => k.source_url && !(k.notes ?? []).some((n) => n.startsWith("style:"))).slice(0, MOST_KITS));
      });
    return () => {
      live = false;
    };
  }, [sb, ws]);
  return kits;
}

/** A form was made: the lists that count or show it read again. */
export function formsChanged(ws: string) {
  invalidate(`forms:${ws}:home`);
  invalidate(`form_names:${ws}`);
  invalidate("app_counts");
  invalidate(`workflows:${ws}`);
}
