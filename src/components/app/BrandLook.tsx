"use client";

// The team's own logo and company name, for the pictures beside every setup (WizardPictures.tsx, docs/brand.md, Setup
// pages): an email, a page or a key is drawn as theirs. The logo is their brand's (Settings, Brand), read once and only
// when a picture shows. Without one, or while it loads, it's the first letter of their name.

import type { SupabaseClient } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { kitsBrandFirst } from "@/lib/brand/workspaceKit";
import { typedHost } from "@/lib/pages/siteWords";
import { logosOf, type KitLite } from "./forms/studio/brandKit";
import { invalidate, must, useQuery } from "./ui";

/** `wide`: a logo that's a word, too long for a round tile. `pale`: made for a dark background, lost on white. */
type LogoShown = { src: string; wide: boolean; pale: boolean };
export type Look = { name: string; site: string; logo: LogoShown | null };
type Who = { sb: SupabaseClient; ws: string; name: string; site?: string };
type LookKit = KitLite & { light?: string | null };

const Ctx = createContext<Who | null>(null);
const COLS = "id, name, tokens, logo_url, logo_svg, source_url, scan_status, light:read_facts->savedLogo->>light";
/** Wider than this many times its height, a logo is a word. */
const WIDE = 1.8;
const READING_MS = 4000;
const key = (ws: string) => `brand_look:${ws}`;
const NONE: LookKit[] = [];

/** Reads the logo again, after the brand changes. */
export const brandLookChanged = (ws: string) => invalidate(key(ws));

/** Who the pictures are for. `site`: an address being typed, before a brand is read from it. */
export function BrandLookProvider({ sb, ws, name, site, children }: Who & { children: React.ReactNode }) {
  const who = useMemo(() => ({ sb, ws, name, site }), [sb, ws, name, site]);
  return <Ctx.Provider value={who}>{children}</Ctx.Provider>;
}

const seen = new Map<string, Promise<LogoShown | null>>();
const SAMPLE = 32;
/** Whether everything drawn in a see-through logo is close to white. */
function isPale(img: HTMLImageElement): boolean {
  const c = document.createElement("canvas");
  c.width = c.height = SAMPLE;
  const g = c.getContext("2d");
  if (!g) return false;
  try {
    g.drawImage(img, 0, 0, SAMPLE, SAMPLE);
    const px = g.getImageData(0, 0, SAMPLE, SAMPLE).data;
    let drawn = 0;
    let light = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3]! < 128) continue;
      drawn++;
      if (0.2126 * px[i]! + 0.7152 * px[i + 1]! + 0.0722 * px[i + 2]! > 215) light++;
    }
    return drawn > 0 && drawn < SAMPLE * SAMPLE * 0.95 && light / drawn > 0.9;
  } catch {
    // The logo's site doesn't let its pixels be read: it stays on white.
    return false;
  }
}

const open = (src: string, readable: boolean) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    if (readable) img.crossOrigin = "anonymous";
    img.referrerPolicy = "no-referrer";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });

/** Loads a logo once to see that it opens, how wide it is and whether it needs a dark tile; null when it doesn't open. */
function measure(src: string): Promise<LogoShown | null> {
  const had = seen.get(src);
  if (had) return had;
  const look = async (): Promise<LogoShown | null> => {
    const img = (await open(src, true)) ?? (await open(src, false));
    return img && { src, wide: img.naturalHeight > 0 && img.naturalWidth / img.naturalHeight > WIDE, pale: isPale(img) };
  };
  const p = look();
  seen.set(src, p);
  return p;
}

/** What a logo sits on. Logos are made for white, so it stays white in dark mode; a white logo gets black. */
const ground = (logo: LogoShown) => (logo.pale ? "bg-black" : "bg-white");

/** The made-up site in an example. Matches "acme.com" in "dev@acme.com"; not "acme.myshopify.com".
 * https://regex101.com/?regex=acme%5C.com%7Cyourcompany%5C.com&testString=dev%40acme.com */
const EXAMPLE_SITE = /acme\.com|yourcompany\.com/g;
const EMPTY: Look = { name: "", site: "", logo: null };

/** The team's name, website and logo. Empty outside the app. */
export function useBrandLook(): Look {
  const who = useContext(Ctx);
  const q = useQuery(who ? key(who.ws) : null, async () => must(await kitsBrandFirst<LookKit>(who!.sb, who!.ws, COLS)) ?? NONE, { staleMs: 60_000 });
  const kit = q.data?.[0];
  const reading = kit?.scan_status === "scanning";
  const { reload } = q;
  useEffect(() => {
    if (!reading) return;
    const t = setInterval(reload, READING_MS);
    return () => clearInterval(t);
  }, [reading, reload]);
  const tries = useMemo(() => [...(kit?.light?.startsWith("https://") ? [kit.light] : []), ...logosOf(kit)], [kit]);
  const [logo, setLogo] = useState<LogoShown | null>(null);
  useEffect(() => {
    let live = true;
    const load = async () => {
      let found: LogoShown | null = null;
      for (const src of tries) if ((found = await measure(src))) break;
      if (live) setLogo(found);
    };
    void load();
    return () => {
      live = false;
    };
  }, [tries]);
  if (!who) return EMPTY;
  return { name: who.name.trim(), site: who.site || typedHost(kit?.source_url ?? ""), logo };
}

/** The example address in a setup's box, on the team's own site when it's known: "mail.yourcompany.com" shows as
 * "mail.northwind.co". */
export function useSiteHint(): (example: string) => string {
  const { site } = useBrandLook();
  const own = site.startsWith("www.") ? site.slice("www.".length) : site;
  return (example) => (own ? example.replaceAll(EXAMPLE_SITE, own) : example);
}

/** Their logo on a tile, or their first letter. */
export function BrandTile({ look, size = 44, round = false }: { look: Look; size?: number; round?: boolean }) {
  const letter = look.name[0]?.toUpperCase() ?? "";
  const box = { width: size, height: size, borderRadius: round ? size : Math.round(size * 0.26) };
  if (look.logo && !look.logo.wide)
    return (
      <span className={`anim-fade flex shrink-0 items-center justify-center overflow-hidden shadow-chip ${ground(look.logo)}`} style={box}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={look.logo.src} alt="" referrerPolicy="no-referrer" className="max-h-full max-w-full object-contain" style={{ width: size * 0.68, height: size * 0.68 }} />
      </span>
    );
  return (
    <span className={`flex shrink-0 items-center justify-center font-medium ${letter ? "bg-ink text-card" : "bg-chip"}`} style={{ ...box, fontSize: size * 0.42 }}>
      {letter}
    </span>
  );
}

/** The top of their page or email: a logo that's a word on its own, else the logo and the company name. */
export function BrandHead({ look, size = 28 }: { look: Look; size?: number }) {
  if (look.logo?.wide)
    return (
      <span className={`anim-fade inline-flex rounded-md px-2 py-1 ${look.logo.pale ? "" : "-ml-2"} ${ground(look.logo)}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={look.logo.src} alt="" referrerPolicy="no-referrer" className="max-w-[180px] object-contain" style={{ height: size }} />
      </span>
    );
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <BrandTile look={look} size={size} />
      {look.name ? <span className="min-w-0 text-[15px] font-medium tracking-[-0.01em] [overflow-wrap:anywhere] text-ink">{look.name}</span> : <span className="block h-3 w-24 rounded-full bg-line-strong" />}
    </span>
  );
}
