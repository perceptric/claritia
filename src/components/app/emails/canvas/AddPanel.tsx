"use client";

// The Insert panel (docs/email-editor-framer.md): every block, column layout, ready-made section and brand component,
// each drawn as it will look in this email's brand. A click (or Enter) adds one where the page says; pressing and
// dragging a tile drops it on any email. Pictures of them are compiled in the browser, only once they scroll into view.

import { useEffect, useMemo, useRef, useState } from "react";
import { newBlock, newWidget, type Block, type EmailDoc } from "@/lib/design/email/doc";
import { galleryPhotoUrl } from "@/lib/design/email/gallery/photos";
import type { BlockType } from "@/lib/design/email/parts";
import { READY_SECTIONS, readyDoc, SECTION_GROUPS, type ReadySection } from "@/lib/design/email/sections";
import type { DesignSystem } from "@/lib/design/model";
import type { Tokens } from "@/lib/forms/brand";
import { buildDoc, filled, type CanvasKit } from "./preview";
import { WIDGETS } from "@/lib/design/email/widgets";
import * as Icons from "../../../Icons";
import { AlignLeft, CalendarIcon, CircleDot, Code, Columns, Footer, Globe, ImageIcon, Layers, ListIcon, LogoIcon, Minus, Search, QuoteIcon, Spacer, Star, TypeIcon, User, Video } from "../../../Icons";

export type AddItem =
  | { kind: "block"; key: string; label: string; type: BlockType; widget?: string }
  | { kind: "columns"; key: string; label: string; widths: number[] }
  | { kind: "component"; key: string; label: string; componentId: string }
  | { kind: "ready"; key: string; label: string; ready: ReadySection };

type Icon = (p: { size?: number; className?: string }) => React.ReactNode;
const block = (type: BlockType, label: string): AddItem => ({ kind: "block", key: type, label, type });
export const BASICS: AddItem[] = [block("heading", "Heading"), block("text", "Text"), block("button", "Button"), block("image", "Image"), block("list", "List"), block("quote", "Quote"), block("divider", "Divider"), block("spacer", "Spacer")];
export const COLUMNS: AddItem[] = [
  { kind: "columns", key: "c2", label: "2 columns", widths: [50, 50] },
  { kind: "columns", key: "c3", label: "3 columns", widths: [33, 34, 33] },
  { kind: "columns", key: "c12", label: "1:2", widths: [33, 67] },
  { kind: "columns", key: "c21", label: "2:1", widths: [67, 33] },
];
export const MORE: AddItem[] = [block("logo", "Logo"), block("social", "Social links"), block("video", "Video"), block("product", "Product"), block("event", "Event"), block("signature", "Signature"), block("footer", "Footer"), block("html", "HTML")];
/** Every widget (src/lib/design/email/widgets.ts) but snippets, which are picked in the writer. */
export const WIDGET_ITEMS: AddItem[] = Object.values(WIDGETS)
  .filter((w) => w.kind !== "snippet" && !w.ownerOnly)
  .map((w) => ({ kind: "block", key: `w:${w.kind}`, label: w.label, type: "widget", widget: w.kind }));
/** A widget's icon, by its name in Icons.tsx. */
export const widgetIcon = (name: string): Icon => ((Icons as unknown as Record<string, Icon>)[name] ?? AlignLeft);
const ICON: Record<string, Icon> = {
  heading: TypeIcon,
  text: AlignLeft,
  button: CircleDot,
  image: ImageIcon,
  list: ListIcon,
  quote: QuoteIcon,
  divider: Minus,
  spacer: Spacer,
  logo: LogoIcon,
  social: Globe,
  video: Video,
  product: Star,
  event: CalendarIcon,
  meeting: CalendarIcon,
  signature: User,
  footer: Footer,
  html: Code,
};

/** What the pictures are drawn with: the brand of the email that takes the new part. */
export type PreviewLook = { system: DesignSystem; tokens: Partial<Tokens>; kits: CanvasKit[]; kitId: string | null };

/** A block as a picture of itself: a sample picture or words where a new one is empty. */
function sampleBlock(it: Extract<AddItem, { kind: "block" }>): Block | null {
  if (["spacer", "html", "video", "logo", "social"].includes(it.type)) return null;
  const b = it.widget ? newWidget(it.widget) : newBlock(it.type);
  if (b.type === "image") return { ...b, src: galleryPhotoUrl("sunny-room", "photo"), alt: "" };
  if (b.type === "product" && "image" in b && !b.image) return { ...b, image: galleryPhotoUrl("coffee-pour", "square") } as Block;
  return b;
}

/** A small drawing of real email HTML, made when it first comes into view. */
function Picture({ make, width, fallback }: { make: () => string; width: number; fallback: React.ReactNode }) {
  const box = useRef<HTMLSpanElement>(null);
  const [html, setHtml] = useState<string | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const maker = useRef(make);
  useEffect(() => {
    maker.current = make;
  });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (seen) => {
        if (!seen.some((x) => x.isIntersecting)) return;
        io.disconnect();
        setSize((s) => ({ ...s, w: el.clientWidth }));
        try {
          setHtml(filled(maker.current()));
        } catch {
          setHtml("");
        }
      },
      { rootMargin: "200px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const z = size.w ? size.w / width : 0;
  return (
    <span ref={box} aria-hidden="true" className="flex w-full items-center justify-center overflow-hidden" style={{ height: size.h ? Math.min(220, Math.max(28, size.h * z)) : 44 }}>
      {html ? (
        <iframe
          title=""
          srcDoc={html}
          sandbox="allow-same-origin"
          tabIndex={-1}
          onLoad={(e) => {
            const d = e.currentTarget.contentDocument;
            const inner = d?.querySelector<HTMLElement>("table") ?? d?.body;
            if (inner) setSize((s) => ({ ...s, h: inner.getBoundingClientRect().height }));
          }}
          className="pointer-events-none shrink-0 border-0 bg-white"
          style={{ width, height: size.h || 200, transform: `scale(${z})`, transformOrigin: "center", opacity: size.h ? 1 : 0, colorScheme: "light" }}
        />
      ) : html === "" ? (
        fallback
      ) : null}
    </span>
  );
}

/** The Insert tab: a search, blocks, columns, ready-made sections by kind and the brand's components. */
export function InsertPanel({ components, look, onAdd, onPress }: { components: { id: string; name: string }[]; look: PreviewLook; onAdd: (item: AddItem) => void; onPress: (item: AddItem, e: React.PointerEvent) => void }) {
  const [tab, setTab] = useState<"blocks" | "sections">("blocks");
  const [q, setQ] = useState("");
  const find = q.trim().toLowerCase();
  const groups = useMemo(() => {
    const cmp: AddItem[] = components.map((c) => ({ kind: "component", key: `cmp:${c.id}`, label: c.name, componentId: c.id }));
    const ready = SECTION_GROUPS.map((g) => ({ title: g as string, wide: true, items: READY_SECTIONS.filter((r) => r.group === g).map((r): AddItem => ({ kind: "ready", key: `r:${r.id}`, label: r.name, ready: r })) }));
    const blocks = [
      { title: "Basics", wide: false, items: BASICS },
      { title: "Columns", wide: false, items: COLUMNS },
      { title: "More", wide: false, items: [...MORE, ...WIDGET_ITEMS] },
    ];
    const mine = cmp.length ? [{ title: "Components", wide: false, items: cmp }] : [];
    if (!find) return tab === "blocks" ? blocks : [...mine, ...ready];
    return [...blocks, ...mine, ...ready].map((g) => ({ ...g, items: g.items.filter((i) => `${i.label} ${g.title}`.toLowerCase().includes(find)) })).filter((g) => g.items.length);
  }, [components, find, tab]);
  const draw = (sections: EmailDoc["sections"], extra: Partial<EmailDoc> = {}) => {
    const flat = { "padding-top": "0px", "padding-bottom": "0px", "background-color": "$background" };
    const doc = { v: 1, kitId: look.kitId ?? undefined, settings: { width: 600, align: "center", darkMode: "off", preheader: "", lang: "en" }, sections, ...extra } as EmailDoc;
    return buildDoc({ ...doc, settings: { ...doc.settings, darkMode: "off" }, styles: { ...(doc.styles ?? {}), email: { ...(doc.styles?.email ?? {}), body: { base: flat } } } } as EmailDoc, look.kits, { system: look.system, tokens: look.tokens });
  };
  const picture = (it: AddItem): (() => string) | null => {
    if (it.kind === "ready")
      return () => {
        const d = readyDoc(it.ready);
        return draw(d.sections, { ...(d.styles ? { styles: d.styles } : {}) });
      };
    if (it.kind !== "block") return null;
    const b = sampleBlock(it);
    return b ? () => draw([{ id: "preview0", stackOnPhone: false, columns: [{ id: "preview1", width: 100, blocks: [b] }] }]) : null;
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-col gap-2 px-3 pb-3">
        <label className="flex h-8 items-center gap-2 rounded-md bg-card px-2 shadow-input hover:shadow-input-hover">
          <Search size={13} className="shrink-0 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search blocks and sections" className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-faint" />
        </label>
        {find ? null : (
          <div role="radiogroup" aria-label="Insert" className="flex h-7 items-center gap-4 text-[13px] font-medium">
            {(["blocks", "sections"] as const).map((t) => (
              <button key={t} type="button" role="radio" aria-checked={tab === t} onClick={() => setTab(t)} className={`h-full border-b-2 ${tab === t ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink"}`}>
                {t === "blocks" ? "Blocks" : "Sections"}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-3 pt-1 pb-4">
        {groups.length ? null : <p className="py-6 text-center text-[13px] text-muted">No matches</p>}
        {groups.map((g) => (
          <section key={g.title} className="flex flex-col gap-2">
            <h3 className="text-[12px] font-medium text-muted">{g.title}</h3>
            <div className={`grid gap-2 ${g.wide ? "grid-cols-1" : "grid-cols-2"}`}>
              {g.items.map((it) => {
                const Ico: Icon = it.kind === "block" ? (it.widget ? widgetIcon(WIDGETS[it.widget]?.icon ?? "") : (ICON[it.type] ?? AlignLeft)) : it.kind === "columns" ? Columns : Layers;
                const make = picture(it);
                return (
                  <button
                    key={it.key}
                    type="button"
                    data-add={it.key}
                    onPointerDown={(e) => {
                      if (e.button !== 0) return;
                      onPress(it, e);
                    }}
                    // Mouse clicks come through onPress (a press without a drag); Enter and Space come here.
                    onClick={(e) => e.detail === 0 && onAdd(it)}
                    className="flex min-w-0 cursor-grab flex-col overflow-hidden rounded-[10px] bg-card text-left shadow-rest outline-none transition-shadow duration-[140ms] hover:shadow-input-hover focus-visible:shadow-focus"
                  >
                    <span className="flex min-h-14 w-full flex-1 items-center justify-center bg-white p-1.5">
                      {make ? (
                        <Picture key={look.kitId ?? ""} make={make} width={it.kind === "ready" ? 600 : 300} fallback={<Ico size={18} className="text-body" />} />
                      ) : it.kind === "columns" ? (
                        <span aria-hidden="true" className="flex h-8 w-full gap-1 px-1">
                          {it.widths.map((w, i) => (
                            <span key={i} className="rounded-[3px] border border-dashed border-signal-line bg-signal-pale" style={{ flex: w }} />
                          ))}
                        </span>
                      ) : (
                        <Ico size={18} className="text-body" />
                      )}
                    </span>
                    <span className="flex min-h-7 w-full items-center gap-1.5 border-t border-line px-2 py-1 text-[12px] leading-tight text-ink">
                      <Ico size={12} className="shrink-0 text-muted" />
                      <span className="min-w-0 break-words">{it.label}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
