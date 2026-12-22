"use client";

// The template gallery (docs/form-templates.md, docs/form-templates-plan.md): every template as a card, with the
// menus over them (category, industry, team, what it does next, features, length). A card opens the form in
// a sheet as the Form Studio page it becomes (src/lib/studio/templatePage.ts), in the template's own style as its
// card shows it, another style, a workspace brand or plain; Use template makes that page and opens it in the Studio.
// One page or Multi-page over the cards redraws every one of them and opens each the same way; the pick stays on this
// computer and in the address (?pages=multi).
// The website's template pages link here (/forms/templates/<template>?theme=<style>) with the style picked there, and
// the menus keep their picks in the address (?category=waiver&team=hr).

import { useEffect, useMemo, useState } from "react";
import { industryLabel, questionCount, templateById, templateBySlug, templateSlug, templateTheme, TEMPLATES } from "@/lib/forms/gallery/catalog";
import { styleCssById } from "@/lib/studio/styleCss";
import { templateDraft } from "@/lib/studio/templatePage";
import { kitWorkflows } from "@/lib/forms/gallery/kit";
import { inSeason, kitById, KITS, type Kit } from "@/lib/forms/gallery/kits";
import { filterTemplates, menuCounts, MENUS, picksFromQuery, picksToQuery, shownValues, valueLabel, type Menu, type Picks, type Sort } from "@/lib/forms/gallery/filter";
import { LENGTHS, lengthOf } from "@/lib/forms/gallery/taxonomy";
import { fontsUrl, isTheme, themeById, THEMES } from "@/lib/forms/gallery/themes";
import type { FormTemplate } from "@/lib/forms/gallery/types";
import { cardCss, cardHtml, cardPages, CARD_FONTS } from "@/lib/forms/gallery/card";
import { isPagesMode, pagesOf, withPages, type PagesMode } from "@/lib/forms/gallery/pages";
import { pickedPages, pickPages } from "@/lib/forms/gallery/pagesPick";
import { AiMark } from "../../Ai";
import { Select } from "../../Select";
import { Sheet } from "../../Sheet";
import { ErrorNote, errorText, invalidate, postJson, Spinner, type ViewProps } from "../../ui";
import { Ic } from "../ic";
import { BTN, CARD, EYEBROW, GHOST, Seg } from "../parts";
import { FormPreview } from "../shared";

/** Every style's fonts, once, so the cards show each style's type. */
function useStyleFonts() {
  useEffect(() => {
    const href = fontsUrl(CARD_FONTS);
    if (document.querySelector(`link[href="${href}"]`)) return;
    const l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = href;
    document.head.appendChild(l);
  }, []);
}

/** A card's picture (src/lib/forms/gallery/card.ts), the same in every gallery. Its words are escaped where it's made. */
function Picture({ t }: { t: FormTemplate }) {
  const html = useMemo(() => ({ __html: cardHtml(t) }), [t]);
  return <span className="block border-b border-line" dangerouslySetInnerHTML={html} />;
}

const PAGES_OPTIONS: { value: PagesMode; label: string }[] = [
  { value: "one", label: "One page" },
  { value: "multi", label: "Multi-page" },
];

/** One page or multi-page, over the cards and in the sheet. */
const PagesSwitch = ({ value, onChange }: { value: PagesMode; onChange: (m: PagesMode) => void }) => <Seg value={value} options={PAGES_OPTIONS} onChange={onChange} label="Pages" />;

/** The sheet's looks besides a brand: the style (the template's own, or one picked) and Claritia's plain look. */
const STYLE = "style";
const PLAIN = "plain";
/** Prefixes on the Look menu's values: a style's id or a brand kit's id. */
const STYLE_PICK = "style:";
const KIT_PICK = "kit:";

const SORTS: { value: Sort; label: string }[] = [
  { value: "popular", label: "Most used" },
  { value: "new", label: "Newest" },
  { value: "az", label: "A to Z" },
];
/** Every menu is a dropdown over the grid: category, the kind of form, industry, team, what it does next, features and length. */
const DROPS: Menu[] = ["family", "kind", "industry", "team", "does", "feature", "length"];

/** The dropdown menus over the grid: each picks several values, and its button counts the picks. */
function Drops({ picks, setPicks, counts }: { picks: Picks; setPicks: (p: Picks) => void; counts: ReturnType<typeof menuCounts> }) {
  const values = useMemo(() => Object.fromEntries(DROPS.map((id) => [id, shownValues(id)])) as Record<Menu, ReturnType<typeof shownValues>>, []);
  return (
    <div role="group" aria-label="Filters" className="flex min-w-0 flex-wrap items-center gap-[8px]">
      {DROPS.map((id) => {
        const m = MENUS.find((x) => x.id === id)!;
        const on = picks[id] ?? [];
        const options = values[id].filter((v) => (counts[id][v.id] ?? 0) > 0 || on.includes(v.id)).map((v) => ({ value: v.id, label: v.label }));
        if (!options.length) return null;
        return (
          <Select<string>
            key={id}
            value=""
            options={options}
            onChange={() => {}}
            many={{
              values: on,
              onChange: (vs) => {
                const next: Picks = { ...picks, [id]: vs };
                if (!vs.length) delete next[id];
                setPicks(next);
              },
            }}
            ariaLabel={m.label}
            down
            menuWidth={220}
            className={`${GHOST} ${on.length ? "text-ink shadow-focus" : ""}`}
            shown={
              <span className="inline-flex items-center gap-[6px]">
                {m.label}
                {on.length ? <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brand px-[5px] text-[11px] text-on-brand tabular-nums">{on.length}</span> : null}
              </span>
            }
          />
        );
      })}
    </div>
  );
}

function toggle(p: Picks, m: Menu, v: string): Picks {
  const now = p[m] ?? [];
  const next = now.includes(v) ? now.filter((x) => x !== v) : [...now, v];
  const out = { ...p, [m]: next };
  if (!next.length) delete out[m];
  return out;
}

/**
 * Describe your form (docs/form-templates-plan.md 5.5): the words are matched to the catalog first, so a template
 * that fits is offered before anything is built; Build with AI opens Form Studio with the words in its message box.
 */
function Describe({ ws, session, navigate, onPick, seed }: Pick<ViewProps, "ws" | "session" | "navigate"> & { onPick: (t: FormTemplate) => void; seed: string }) {
  const [text, setText] = useState(seed);
  const [found, setFound] = useState<{ q: string; ids: string[] }>({ q: "", ids: [] });
  const q = text.trim();
  useEffect(() => {
    if (q.length < 8) return;
    let live = true;
    const t = setTimeout(() => {
      postJson<{ ids: string[] }>(session, "/api/forms/templates/match", { workspaceId: ws.id, text: q })
        .then((r) => live && setFound({ q, ids: r.ids }))
        // Only suggestions: when the match fails, Build with AI still works.
        .catch(() => undefined);
    }, 600);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, session, ws.id]);
  const picks = found.q === q && q.length >= 8 ? found.ids.map((x) => templateById(x)).filter((x): x is FormTemplate => !!x) : [];
  const build = () => navigate("forms", "new", q ? `ask=${encodeURIComponent(q)}` : undefined);
  return (
    <div className={`${CARD} flex flex-col gap-[10px] p-[16px]`}>
      <label className="flex flex-col gap-[8px]">
        <span className="flex items-center gap-[6px] text-[14px] font-medium text-ink">
          <AiMark size={14} />
          Describe the form you need
        </span>
        <span className="flex flex-wrap gap-[8px]">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && build()}
            maxLength={300}
            placeholder="A deposit form for custom cake orders"
            className="h-[36px] min-w-[220px] flex-1 rounded-sm border border-line bg-card px-[10px] text-[13px] text-ink outline-none placeholder:text-muted"
          />
          <button type="button" className={BTN} onClick={build}>
            <Ic n="wand" />
            Build with AI
          </button>
        </span>
      </label>
      {picks.length ? (
        <div className="flex flex-wrap items-center gap-[6px]">
          {picks.map((t) => (
            <button key={t.id} type="button" onClick={() => onPick(t)} className="press inline-flex h-[28px] items-center gap-[6px] rounded-sm bg-card shadow-chip px-[12px] text-[13px] text-body hover:shadow-input-hover hover:text-ink">
              Start from {t.name}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function KitCard({ k, onOpen }: { k: Kit; onOpen: () => void }) {
  const list = k.templates.map((x) => templateById(x)).filter((x): x is FormTemplate => !!x);
  return (
    <button type="button" onClick={onOpen} className={`${CARD} press flex w-[250px] shrink-0 flex-col gap-[8px] p-[14px] text-left transition-colors duration-[120ms] hover:border-ink`}>
      <span className="text-[14px] font-medium text-ink">{k.name}</span>
      <span className="flex flex-col gap-[2px] text-[13px] text-muted">
        {list.map((t) => (
          <span key={t.id} className="truncate">
            {t.name}
          </span>
        ))}
      </span>
      <span className="mt-auto pt-[4px] text-[12px] text-faint">{list.length} forms</span>
    </button>
  );
}

/** A starter kit: its forms, and one button that makes them all, on one page or in pages as the cards show them. */
function KitSheet({ k, pages, ws, session, navigate, onClose, onPick }: Pick<ViewProps, "ws" | "session" | "navigate"> & { k: Kit; pages: PagesMode; onClose: () => void; onPick: (t: FormTemplate) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const list = k.templates.map((x) => templateById(x)).filter((x): x is FormTemplate => !!x);
  const add = async () => {
    setBusy(true);
    setError("");
    try {
      await postJson<{ ids: string[]; failed: string[] }>(session, "/api/forms/templates/kit", { workspaceId: ws.id, kit: k.id, pages });
      invalidate(`forms:${ws.id}:home`);
      invalidate(`form_names:${ws.id}`);
      invalidate("app_counts");
      invalidate(`workflows:${ws.id}`);
      navigate("forms");
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  return (
    <Sheet
      title={k.name}
      onClose={onClose}
      footer={
        <>
          <ErrorNote message={error} />
          <span className="flex-1" />
          <button type="button" className={BTN} onClick={add} disabled={busy}>
            {busy ? <Spinner size={12} /> : null}
            {busy ? "Making them…" : `Add all ${list.length}`}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-[8px] p-[16px]">
        {list.map((t) => (
          <button key={t.id} type="button" onClick={() => onPick(t)} className={`${CARD} press flex flex-col gap-[2px] p-[12px] text-left hover:border-ink`}>
            <span className="text-[14px] font-medium text-ink">{t.name}</span>
            <span className="text-[13px] text-muted">{t.blurb}</span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}

const lengthLabel = (t: FormTemplate) => LENGTHS.find((l) => l.id === lengthOf(t))!.label;

/** A workspace brand the sheet can show the page in: the ones read from a site, with the stylesheet the Studio uses. */
type BrandKit = { id: string; name: string; studio_css: string | null; logo_url: string | null };

function useBrandKits(sb: ViewProps["sb"], ws: string) {
  const [kits, setKits] = useState<BrandKit[]>([]);
  useEffect(() => {
    let live = true;
    sb.from("brand_kits")
      .select("id, name, studio_css, logo_url, source_url, notes")
      .eq("workspace_id", ws)
      .order("created_at")
      .then(({ data }) => {
        const rows = (data ?? []) as (BrandKit & { source_url: string | null; notes: string[] | null })[];
        if (live) setKits(rows.filter((k) => k.source_url && !(k.notes ?? []).some((n) => n.startsWith("style:"))).slice(0, 6));
      });
    return () => {
      live = false;
    };
  }, [sb, ws]);
  return kits;
}

const CHIP = "press inline-flex min-h-[26px] items-center gap-[6px] rounded-sm px-[10px] text-[13px]";
const chipOn = (on: boolean) => (on ? "bg-card text-ink shadow-focus" : "bg-card text-body shadow-chip hover:text-ink");

/** A style's colors, as a small pill. */
function StyleSwatch({ id }: { id: string }) {
  const th = themeById(id);
  return (
    <span aria-hidden="true" className="inline-flex h-[12px] w-[20px] shrink-0 overflow-hidden rounded-full shadow-chip">
      <i className="flex-1" style={{ background: th.soft }} />
      <i className="flex-1" style={{ background: th.accent }} />
    </span>
  );
}

export function TemplatesPage({ sb, ws, session, navigate, id }: ViewProps) {
  useStyleFonts();
  const [picks, setPicks] = useState<Picks>(() => (typeof window === "undefined" ? {} : picksFromQuery(new URLSearchParams(window.location.search))));
  const [sort, setSort] = useState<Sort>("popular");
  const [text, setText] = useState("");
  // ?kit=<id> (the website's starter kits) opens that kit.
  const [kitOpen, setKitOpen] = useState<Kit | null>(() => (typeof window === "undefined" ? null : (kitById(new URLSearchParams(window.location.search).get("kit") ?? "") ?? null)));
  const season = useMemo(() => inSeason(new Date().getMonth() + 1).slice(0, 8), []);
  const [open, setOpenRaw] = useState<FormTemplate | null>(() => templateBySlug(id.split("/")[1] ?? "") ?? null);
  // The look: the style (the one picked on the website, ?theme=, else each template's own), a brand, or plain.
  const [look, setLook] = useState<string>(STYLE);
  const [style, setStyle] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const q = new URLSearchParams(window.location.search).get("theme");
    return isTheme(q) ? q : null;
  });
  // One page or multi-page, for every card and the one that's open: the address's (?pages=, from the website), the
  // way a template linked to on its own comes, or the last pick on this computer.
  const [pages, setPagesRaw] = useState<PagesMode>(() => {
    if (typeof window === "undefined") return "one";
    const q = new URLSearchParams(window.location.search).get("pages");
    return isPagesMode(q) ? q : open ? pagesOf(open) : pickedPages();
  });
  const setPages = (m: PagesMode) => {
    setPagesRaw(m);
    pickPages(m);
  };
  // Another template opens in its own style, as its card shows it.
  const setOpen = (t: FormTemplate | null) => {
    if (t && t.id !== open?.id) {
      setLook(STYLE);
      setStyle(null);
    }
    setOpenRaw(t);
  };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const list = useMemo(() => filterTemplates(picks, text, sort), [picks, text, sort]);
  const counts = useMemo(() => menuCounts(picks, text), [picks, text]);
  const kits = useBrandKits(sb, ws.id);
  const styleId = open ? (style ?? templateTheme(open)) : null;
  const kit = look !== STYLE && look !== PLAIN ? (kits.find((k) => k.id === look) ?? null) : null;
  const inStyle = look === STYLE && !!styleId;
  // The template on one page or in pages, as Use template makes it.
  const shown = useMemo(() => (open ? withPages(open, pages) : null), [open, pages]);
  // The page the template becomes, in that look's stylesheet, as Use template makes it.
  const form = useMemo(() => {
    try {
      return shown ? templateDraft(shown, kit ? (kit.studio_css ?? "") : inStyle ? styleCssById(styleId) : "") : null;
    } catch {
      return null;
    }
  }, [shown, kit, inStyle, styleId]);
  const tags = MENUS.flatMap((m) =>
    (picks[m.id] ?? []).map((v) => ({
      m: m.id,
      v,
      label: valueLabel(m.id, v),
    })),
  );

  useEffect(() => {
    const way = pages === "multi" ? "pages=multi" : "";
    const q = [picksToQuery(picks), way].filter(Boolean).join("&");
    const sq = new URLSearchParams({ ...(style ? { theme: style } : {}), pages }).toString();
    const path = open ? `/forms/templates/${templateSlug(open)}?${sq}` : `/forms/templates${q ? `?${q}` : ""}`;
    window.history.replaceState(null, "", path);
  }, [open, picks, style, pages]);

  const use = async () => {
    if (!open) return;
    setBusy(true);
    setError("");
    try {
      const r = await postJson<{ id: string }>(session, "/api/forms/templates", {
        workspaceId: ws.id,
        template: open.id,
        ...(kit ? { kitId: kit.id } : inStyle ? { theme: styleId } : { plain: true }),
        pages,
      });
      invalidate(`forms:${ws.id}:home`);
      invalidate(`form_names:${ws.id}`);
      invalidate("app_counts");
      invalidate(`workflows:${ws.id}`);
      navigate("forms", r.id);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  const clear = () => {
    setPicks({});
    setText("");
  };
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex min-h-[64px] shrink-0 flex-wrap items-center gap-[8px] border-b border-line px-[16px] py-[12px] text-[14px] font-medium md:px-[24px]">
        <button type="button" className="text-muted hover:text-ink" onClick={() => navigate("forms")}>
          Forms
        </button>
        <span className="text-faint">/</span>
        <h1 className="text-[22px] leading-[1.25] font-bold tracking-[-0.028em] text-ink">Form templates</h1>
        <span className="flex-1" />
        <button type="button" className={GHOST} onClick={() => navigate("forms", "new")}>
          <Ic n="wand" />
          Build with AI
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-[16px] pt-[16px] pb-[32px] sm:px-[clamp(16px,2.5vw,28px)]">
        <div className="mx-auto flex max-w-[1240px] gap-[28px]">
          <div className="flex min-w-0 flex-1 flex-col gap-[14px]">
            <div className="flex flex-wrap items-center gap-[8px]">
              <label className="flex h-[36px] min-w-[200px] flex-1 items-center gap-[8px] rounded-sm border border-line bg-card px-[10px] text-muted">
                <Ic n="search" />
                <input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={`Search ${TEMPLATES.length.toLocaleString("en-US")} form templates`}
                  aria-label="Search form templates"
                  className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-muted"
                />
              </label>
              <Select<Sort> value={sort} options={SORTS} onChange={setSort} ariaLabel="Sort" className={`${GHOST} justify-between`} align="right" />
            </div>
            <Drops picks={picks} setPicks={setPicks} counts={counts} />
            {tags.length ? (
              <div className="flex flex-wrap items-center gap-[6px]">
                {tags.map((x) => (
                  <button
                    key={`${x.m}:${x.v}`}
                    type="button"
                    onClick={() => setPicks(toggle(picks, x.m, x.v))}
                    aria-label={`Remove ${x.label}`}
                    className="press inline-flex h-[28px] items-center gap-[6px] rounded-sm border border-ink bg-ink pr-[8px] pl-[12px] text-[13px] text-card"
                  >
                    {x.label}
                    <Ic n="x" />
                  </button>
                ))}
                <button type="button" className="h-[28px] px-[8px] text-[13px] text-muted hover:text-ink" onClick={() => setPicks({})}>
                  Clear all
                </button>
              </div>
            ) : null}
            {!tags.length && !text ? (
              <section aria-label="Starter kits" className="flex flex-col gap-[8px]">
                <p className={EYEBROW}>Starter kits</p>
                <div className="-mx-[2px] flex gap-[10px] overflow-x-auto px-[2px] pb-[4px]">
                  {KITS.map((k) => (
                    <KitCard key={k.id} k={k} onOpen={() => setKitOpen(k)} />
                  ))}
                </div>
              </section>
            ) : picks.industry?.length === 1 && kitById(picks.industry[0]!.replace(/_/g, "-")) ? (
              <KitCard k={kitById(picks.industry[0]!.replace(/_/g, "-"))!} onOpen={() => setKitOpen(kitById(picks.industry![0]!.replace(/_/g, "-"))!)} />
            ) : null}
            {!tags.length && !text && season.length >= 3 ? (
              <section aria-label="In season" className="flex flex-col gap-[8px]">
                <p className={EYEBROW}>In season</p>
                <div className="flex flex-wrap gap-[6px]">
                  {season.map((t) => (
                    <button key={t.id} type="button" onClick={() => (setError(""), setOpen(t))} className="press inline-flex h-[28px] items-center rounded-sm bg-card shadow-chip px-[12px] text-[13px] text-body hover:shadow-input-hover hover:text-ink">
                      {t.name}
                    </button>
                  ))}
                </div>
              </section>
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-[8px]">
              <p className="text-[13px] text-muted tabular-nums">{list.length.toLocaleString("en-US")} form templates</p>
              <PagesSwitch value={pages} onChange={setPages} />
            </div>
            <style>{cardCss()}</style>
            {list.length ? (
              <div data-pages={pages} className="grid gap-[14px] sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {list.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setError("");
                        setOpen(t);
                      }}
                      className={`${CARD} press flex flex-col overflow-hidden text-left transition-colors duration-[120ms] [contain-intrinsic-size:auto_400px] [content-visibility:auto] hover:border-ink`}
                      aria-label={`Preview ${t.name}`}
                    >
                      <Picture t={t} />
                      <span className="flex flex-1 flex-col gap-[4px] p-[14px]">
                        <span className="flex items-baseline justify-between gap-[8px]">
                          <span className="text-[14px] font-medium text-ink">{t.name}</span>
                          <span className="shrink-0 text-[12px] text-faint tabular-nums">
                            <span className="fc-o">1 page</span>
                            <span className="fc-m">{cardPages(t)} pages</span>
                          </span>
                        </span>
                        <span className="line-clamp-2 text-[13px] text-muted">{t.blurb}</span>
                        <span className="mt-auto pt-[6px] text-[12px] text-faint">
                          {industryLabel(t.industry)}, {lengthLabel(t).toLowerCase()}
                        </span>
                      </span>
                    </button>
                ))}
              </div>
            ) : (
              <div className={`${CARD} flex flex-col items-center gap-[8px] px-[16px] py-[48px] text-center`}>
                <p className="text-[14px] font-medium text-ink">No matches</p>
                <button type="button" className={GHOST} onClick={clear}>
                  <Ic n="x" />
                  Clear
                </button>
              </div>
            )}
            <Describe
              key={list.length ? "more" : `none:${text}`}
              ws={ws}
              session={session}
              navigate={navigate}
              seed={list.length ? "" : text}
              onPick={(t) => {
                setError("");
                setOpen(t);
              }}
            />
          </div>
        </div>
      </div>
      {kitOpen ? (
        <KitSheet
          k={kitOpen}
          pages={pages}
          ws={ws}
          session={session}
          navigate={navigate}
          onClose={() => setKitOpen(null)}
          onPick={(t) => {
            setKitOpen(null);
            setError("");
            setOpen(t);
          }}
        />
      ) : null}
      {open && form ? (
        <Sheet
          title={open.name}
          wide
          onClose={() => setOpen(null)}
          footer={
            <>
              <ErrorNote message={error} />
              <span className="flex-1" />
              <button type="button" className={BTN} onClick={use} disabled={busy}>
                {busy ? <Spinner size={12} /> : null}
                {busy ? "Making it…" : "Use form template"}
              </button>
            </>
          }
        >
          <div className="flex flex-col gap-[14px] p-[16px]">
            <p className="text-[13px] text-muted">{open.blurb}</p>
            <div aria-label="Comes with" className="flex flex-wrap items-center gap-[6px] text-[13px] text-body">
              {["Form", ...(kitWorkflows(open).length ? ["Follow-up"] : [])].map((x, i) => (
                <span key={x} className="flex items-center gap-[6px]">
                  {i ? (
                    <span aria-hidden="true" className="-rotate-90 text-faint">
                      <Ic n="chev" />
                    </span>
                  ) : null}
                  <span className="inline-flex h-[24px] items-center rounded-sm bg-card shadow-chip px-[10px]">{x}</span>
                </span>
              ))}
            </div>
            <div className="flex flex-col gap-[8px]">
              <p className={EYEBROW}>Look</p>
              <Select<string>
                ariaLabel="Look"
                className="w-full h-9 rounded-sm bg-card px-3.5 text-[13px] text-ink shadow-input"
                value={kit ? `${KIT_PICK}${kit.id}` : inStyle && styleId ? `${STYLE_PICK}${styleId}` : PLAIN}
                options={[
                  ...THEMES.map((th) => ({ value: `${STYLE_PICK}${th.id}`, label: `${th.name} style`, hint: th.mood, group: "Styles", icon: <StyleSwatch id={th.id} /> })),
                  ...kits.map((k) => ({ value: `${KIT_PICK}${k.id}`, label: k.name, group: "Brand kits" })),
                  { value: PLAIN, label: "Plain", group: "Other" },
                ]}
                onChange={(v) => {
                  if (v.startsWith(STYLE_PICK)) {
                    setStyle(v.slice(STYLE_PICK.length));
                    setLook(STYLE);
                  } else setLook(v.startsWith(KIT_PICK) ? v.slice(KIT_PICK.length) : PLAIN);
                }}
              />
            </div>
            <div className="flex flex-col gap-[8px]">
              <p className={EYEBROW}>Pages</p>
              <span className="flex">
                <PagesSwitch value={pages} onChange={setPages} />
              </span>
            </div>
            {shown && shown.schema.pages.length > 1 ? (
              <ol aria-label="Page list" className="flex flex-wrap items-center gap-[6px] text-[13px] text-body">
                {shown.schema.pages.map((p, i) => (
                  <li key={i} className="flex items-center gap-[6px]">
                    {i ? (
                      <span aria-hidden="true" className="-rotate-90 text-faint">
                        <Ic n="chev" />
                      </span>
                    ) : null}
                    <span className="inline-flex h-[24px] items-center gap-[6px] rounded-sm bg-card px-[10px] shadow-chip">
                      <span className="text-faint tabular-nums">{i + 1}</span>
                      {p.title ?? `Page ${i + 1}`}
                    </span>
                  </li>
                ))}
              </ol>
            ) : null}
            {/* The Studio page fills its own frame, in the brand's background, as it shows on the form's page. */}
            <div className="keep-light min-w-0 overflow-hidden rounded-[12px] shadow-rest">
              <FormPreview key={`${open.id}:${pages}:${kit?.id ?? (inStyle ? styleId : PLAIN)}`} form={form} logo={kit?.logo_url ?? null} />
            </div>
          </div>
        </Sheet>
      ) : null}
    </div>
  );
}
