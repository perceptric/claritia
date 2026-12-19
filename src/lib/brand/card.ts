// What the brand card shows (docs/brand-reader.md): logo, colors by role, fonts, 3 sample photos and the voice line,
// read safely from the kit's saved facts so a partial or old row never breaks the card.

import type { ColorRole } from "./roles.ts";
import { cleanSteps, type ReadSteps } from "./readSteps.ts";

export type CardKit = {
  id: string;
  name: string;
  source_url: string | null;
  logo_url: string | null;
  read_steps?: unknown;
  read_facts?: unknown;
  read_photos?: unknown;
  design_guide?: string | null;
  image_guide?: string | null;
  voice_line?: string | null;
  guides_edited?: string[] | null;
  card_ok_at?: string | null;
};
export type Card = {
  steps: ReadSteps;
  logo: { light: string | null; dark: string | null; svg: string | null };
  colors: { role: ColorRole; hex: string }[];
  fonts: { heading: string | null; body: string | null; headingStack: string; bodyStack: string };
  button: { radius: string; weight: string; transform: string | null } | null;
  field: { radius: string } | null;
  photos: { url: string; alt: string }[];
  voice: string;
  hasGuides: boolean;
};

export const CARD_COLS = "id, name, source_url, logo_url, read_steps, read_facts, read_photos, design_guide, image_guide, voice_line, guides_edited, card_ok_at";
export const ROLE_LABEL: Record<ColorRole, string> = { primary: "Primary", accent: "Accent", ink: "Ink", muted: "Muted", surface: "Surface", hairline: "Hairline" };
const ROLES: readonly string[] = Object.keys(ROLE_LABEL);
const SAMPLE_PHOTOS = 3;
// A #rrggbb color and nothing else. Matches "#2563eb"; rejects "red", "#fff" and "#2563eb;x".
// https://regex101.com/?regex=%5E%23%5B0-9a-f%5D%7B6%7D%24&flags=i&testString=%232563eb
const HEX = /^#[0-9a-f]{6}$/i;
// A CSS length the card can use as is. Matches "999px", "0.5rem", "8"; rejects "calc(1px)" and "8px;x".
// https://regex101.com/?regex=%5E%5Cd%2B(%5C.%5Cd%2B)%3F(px%7Crem%7Cem%7C%25)%3F%24&testString=999px
const LENGTH = /^\d+(\.\d+)?(px|rem|em|%)?$/;
// A font weight. Matches "600", "bold"; rejects "600;x".
// https://regex101.com/?regex=%5E(%5Cd%7B3%7D%7Cnormal%7Cbold)%24&testString=600
const WEIGHT = /^(\d{3}|normal|bold)$/;

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const https = (v: unknown): string | null => {
  const s = str(v);
  return s && s.startsWith("https://") ? s : null;
};

export function cardOf(kit: CardKit): Card {
  const facts = obj(kit.read_facts);
  const fonts = obj(facts.fonts);
  const fallbacks = obj(fonts.fallbacks);
  const logos = obj(facts.logos);
  const saved = obj(facts.savedLogo);
  const parts = obj(facts.parts);
  const button = obj(parts.button);
  const field = obj(parts.field);
  const colors = (Array.isArray(facts.colors) ? facts.colors : []).flatMap((c) => {
    const o = obj(c);
    return typeof o.role === "string" && ROLES.includes(o.role) && typeof o.hex === "string" && HEX.test(o.hex) ? [{ role: o.role as ColorRole, hex: o.hex.toLowerCase() }] : [];
  });
  const photos = (Array.isArray(kit.read_photos) ? kit.read_photos : []).flatMap((p) => {
    const o = obj(p);
    const url = https(o.url);
    return url ? [{ url, alt: str(o.alt) ?? "" }] : [];
  });
  const family = (f: unknown) => str(f);
  const stack = (f: string | null, fb: unknown) => [f ? `"${f}"` : null, str(fb) ?? "sans-serif"].filter(Boolean).join(", ");
  const len = (v: unknown, d: string) => (typeof v === "string" && LENGTH.test(v) ? v : d);
  return {
    steps: cleanSteps(kit.read_steps),
    logo: { light: https(saved.light) ?? https(kit.logo_url), dark: https(saved.dark), svg: str(logos.svg) },
    colors,
    fonts: { heading: family(fonts.heading), body: family(fonts.body), headingStack: stack(family(fonts.heading) ?? family(fonts.body), fallbacks.heading), bodyStack: stack(family(fonts.body), fallbacks.body) },
    button: Object.keys(button).length ? { radius: len(button.radius, "6px"), weight: typeof button.weight === "string" && WEIGHT.test(button.weight) ? button.weight : "500", transform: button.transform === "uppercase" ? "uppercase" : null } : null,
    field: Object.keys(field).length ? { radius: len(field.radius, "6px") } : null,
    photos: photos.slice(0, SAMPLE_PHOTOS),
    voice: kit.voice_line ?? "",
    hasGuides: !!(kit.design_guide || kit.image_guide),
  };
}

/** The color for a role, falling back through the roles a card always has. */
export function roleHex(card: Card, role: ColorRole): string {
  const pick = (r: ColorRole) => card.colors.find((c) => c.role === r)?.hex;
  const fallback: Record<ColorRole, ColorRole[]> = { primary: ["primary", "ink"], accent: ["accent", "primary"], ink: ["ink"], muted: ["muted", "ink"], surface: ["surface"], hairline: ["hairline", "muted"] };
  const DEFAULTS: Record<ColorRole, string> = { primary: "#111111", accent: "#111111", ink: "#111111", muted: "#6b7280", surface: "#ffffff", hairline: "#e5e7eb" };
  return fallback[role].map(pick).find(Boolean) ?? DEFAULTS[role];
}
