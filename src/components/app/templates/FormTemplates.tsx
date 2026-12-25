"use client";

// Templates › Forms (docs/form-templates.md, docs/templates-page.md): every form template as a card. On the left:
// all of them, the starter kits, what's in season, then each category and industry; a picked one opens into its
// smaller groups. Behind Filters: the kind of form, team, what it does next, features and length. One page or
// Multi-page redraws every card and opens each the same way. A card opens on a page of its own (FormTemplatePage.tsx),
// and so does a kit (KitPage.tsx).
// The website links here with the picks in the address: ?category=waiver&team=hr, ?theme=<style>, ?pages=multi,
// ?kit=<id>, and /templates/forms/<template>.

import { useEffect, useMemo, useState } from "react";
import { industryLabel, templateById, templateBySlug, templateSlug, TEMPLATES } from "@/lib/forms/gallery/catalog";
import { cardPages } from "@/lib/forms/gallery/card";
import { filterTemplates, menuCounts, MENUS, picksFromQuery, picksToQuery, shownValues, valueLabel, type Menu, type Picks, type Sort } from "@/lib/forms/gallery/filter";
import { inSeason, kitById, KITS, type Kit } from "@/lib/forms/gallery/kits";
import { isPagesMode, pagesOf, type PagesMode } from "@/lib/forms/gallery/pages";
import { pickedPages } from "@/lib/forms/gallery/pagesPick";
import type { Family } from "@/lib/forms/gallery/taxonomy";
import { OWN_LOOK } from "@/lib/brandStart";
import { isTheme } from "@/lib/forms/gallery/themes";
import type { FormTemplate } from "@/lib/forms/gallery/types";
import { Box, ChevronRight, Grid, Sun } from "../../Icons";
import { AiMark } from "../Ai";
import { OwnAiButton } from "../forms/OwnAi";
import { Select } from "../Select";
import { Button, Empty, Field, Input, postJson, type ViewProps } from "../ui";
import { FormTemplatePage } from "./FormTemplatePage";
import { CardStyles, FormThumb, PagesSwitch } from "./formParts";
import { Gallery, Tiles, useAddress, type Choice, type ChoiceGroup } from "./Gallery";
import { KitPage } from "./KitPage";
import { FAMILY_ICONS } from "./rowIcons";
import { TemplateTile } from "./Tile";

type View = "all" | "kits" | "season";
const SORTS: { value: Sort; label: string }[] = [
  { value: "popular", label: "Most popular" },
  { value: "new", label: "Newest" },
  { value: "az", label: "A to Z" },
];
/** The menus behind Filters. */
const MORE: Menu[] = ["kind", "team", "does", "feature", "length"];
/** Each list on the left and the smaller groups inside it. */
const INSIDE = { family: "category", industry: "sub" } as const;
type Side = keyof typeof INSIDE;
const MIN_SEASON = 3;
const PICK = "press inline-flex h-[34px] shrink-0 items-center gap-1.5 rounded-md bg-card px-3 text-[14px] text-body shadow-outline hover:text-ink";

const listed = (k: Kit) => k.templates.map((x) => templateById(x)).filter((x): x is FormTemplate => !!x);
const kitOf = (industry: string | undefined) => (industry ? kitById(industry === "general" ? "any-business" : industry.replace(/_/g, "-")) : undefined);

/** The menus behind Filters: each picks several, and its button counts them. */
function MoreMenus({ picks, setPicks, counts }: { picks: Picks; setPicks: (p: Picks) => void; counts: ReturnType<typeof menuCounts> }) {
  const values = useMemo(() => Object.fromEntries(MORE.map((id) => [id, shownValues(id)])) as Record<Menu, ReturnType<typeof shownValues>>, []);
  return MORE.map((id) => {
    const { label } = MENUS.find((x) => x.id === id)!;
    const on = picks[id] ?? [];
    const options = values[id].filter((v) => (counts[id][v.id] ?? 0) > 0 || on.includes(v.id)).map((v) => ({ value: v.id, label: v.label }));
    if (!options.length) return null;
    return (
      <Select<string>
        key={id}
        value=""
        options={options}
        onChange={() => {}}
        many={{ values: on, onChange: (vs) => setPicks({ ...picks, [id]: vs.length ? vs : undefined }) }}
        ariaLabel={label}
        down
        menuWidth={220}
        className={`${PICK} ${on.length ? "text-ink shadow-picked" : ""}`}
        shown={
          <span className="inline-flex items-center gap-1.5">
            {label}
            {on.length ? <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brand px-[5px] text-[11px] text-on-brand tabular-nums">{on.length}</span> : null}
          </span>
        }
      />
    );
  });
}

/** A list on the left: its groups with how many each holds, the picked one open into its smaller groups. */
function sideGroup(m: Side, label: string, any: string, picks: Picks, counts: ReturnType<typeof menuCounts>): ChoiceGroup {
  const sub = INSIDE[m];
  const parents = new Set([...(picks[m] ?? []), ...(picks[sub] ?? []).map((v) => shownValues(sub).find((x) => x.id === v)?.parent ?? "")]);
  const choices: Choice[] = shownValues(m)
    .filter((v) => (counts[m][v.id] ?? 0) > 0 || parents.has(v.id))
    .map((v) => ({
      key: `${m}:${v.id}`,
      label: v.label,
      count: counts[m][v.id] ?? 0,
      on: !!picks[m]?.includes(v.id),
      icon: m === "family" ? FAMILY_ICONS[v.id as Family] : undefined,
      inside: parents.has(v.id)
        ? shownValues(sub)
            .filter((x) => x.parent === v.id && ((counts[sub][x.id] ?? 0) > 0 || picks[sub]?.includes(x.id)))
            .map((x) => ({ key: `${sub}:${x.id}`, label: x.label, count: counts[sub][x.id] ?? 0, on: !!picks[sub]?.includes(x.id) }))
        : undefined,
    }));
  return { label, any, choices };
}

/**
 * Nothing fits the words: they describe a form instead (docs/form-templates-plan.md 5.5). They're matched to the
 * catalog first, so a template that fits is offered before anything is built; Create with Tia opens Form Studio with
 * the words in its message box.
 */
function Describe({ ws, session, navigate, seed, onPick }: Pick<ViewProps, "ws" | "session" | "navigate"> & { seed: string; onPick: (t: FormTemplate) => void }) {
  const [text, setText] = useState(seed);
  const [found, setFound] = useState<{ q: string; ids: string[] }>({ q: "", ids: [] });
  const q = text.trim();
  const enough = q.length >= 8;
  useEffect(() => {
    if (!enough) return;
    let live = true;
    const t = setTimeout(() => {
      postJson<{ ids: string[] }>(session, "/api/forms/templates/match", { workspaceId: ws.id, text: q })
        .then((r) => live && setFound({ q, ids: r.ids }))
        // Only suggestions: when the match fails, Create with Tia still works.
        .catch(() => undefined);
    }, 600);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, enough, session, ws.id]);
  const picks = enough && found.q === q ? found.ids.map((x) => templateById(x)).filter((x): x is FormTemplate => !!x) : [];
  return (
    <form
      className="flex w-[440px] max-w-full flex-col gap-3 text-left"
      onSubmit={(e) => {
        e.preventDefault();
        navigate("forms", "new", q ? `ask=${encodeURIComponent(q)}` : undefined);
      }}
    >
      <Field label="Form description">
        <Input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder="A deposit form for custom cake orders" />
      </Field>
      <span className="flex flex-wrap gap-2">
        <Button type="submit" icon={<AiMark size={13} />}>
          Create with Tia
        </Button>
        {picks.map((t) => (
          <Button key={t.id} type="button" variant="ghost" onClick={() => onPick(t)}>
            {t.name}
          </Button>
        ))}
      </span>
    </form>
  );
}

/** How many of a kit's forms its card names. */
const NAMED = 3;

/** A starter kit's card: its first form on top of the stack, with the others' names under it. */
function KitTile({ k, onOpen }: { k: Kit; onOpen: () => void }) {
  const forms = listed(k);
  return (
    <TemplateTile
      name={k.name}
      label={`Open ${k.name}`}
      line={`${forms.slice(0, NAMED).map((t) => t.name).join(", ")}${forms.length > NAMED ? ` and ${forms.length - NAMED} more` : ""}`}
      foot={`${forms.length} forms`}
      onOpen={onOpen}
      picture={
        <span aria-hidden="true" className="flex h-[212px] flex-col items-center overflow-hidden border-b border-line bg-paper-deep pt-5 [--fc-height:200px]">
          <span className="h-2 w-[60%] shrink-0 rounded-t-[8px] bg-card opacity-60 shadow-rest" />
          <span className="h-2 w-[68%] shrink-0 rounded-t-[8px] bg-card opacity-85 shadow-rest" />
          <FormThumb t={forms[0]!} className="w-[76%] shrink-0 overflow-hidden rounded-t-[10px] shadow-hover" />
        </span>
      }
    />
  );
}

const query = () => new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);

export function FormTemplates(props: ViewProps & { open: string | null }) {
  const { navigate } = props;
  const [picks, setPicksRaw] = useState<Picks>(() => picksFromQuery(query()));
  const [view, setView] = useState<View>(() => (query().get("view") === "kits" ? "kits" : query().get("view") === "season" ? "season" : "all"));
  const [sort, setSort] = useState<Sort>("popular");
  const [text, setText] = useState("");
  const [open, setOpenRaw] = useState<FormTemplate | null>(() => templateBySlug(props.open ?? "") ?? null);
  const [kit, setKit] = useState<Kit | null>(() => kitById(query().get("kit") ?? "") ?? null);
  // The style picked on the website (?theme=), for the template it was picked for; the rest open in their own.
  const [style, setStyle] = useState<string | null>(() => {
    const q = query().get("theme");
    return isTheme(q) || q === OWN_LOOK ? q : null;
  });
  // One page or multi-page, for every card and the one that's open: the address's (from the website), the way a
  // template linked to on its own comes, or the last pick on this computer.
  const [pages, setPages] = useState<PagesMode>(() => {
    const q = query().get("pages");
    return isPagesMode(q) ? q : open ? pagesOf(open) : pickedPages();
  });
  const season = useMemo(() => inSeason(new Date().getMonth() + 1), []);
  const from = view === "season" ? season : TEMPLATES;
  const list = useMemo(() => filterTemplates(picks, text, sort, {}, from), [picks, text, sort, from]);
  const counts = useMemo(() => menuCounts(picks, text, from), [picks, text, from]);
  const setPicks = (p: Picks) => setPicksRaw(Object.fromEntries(Object.entries(p).filter(([, v]) => v?.length)) as Picks);
  const setOpen = (t: FormTemplate | null) => {
    if (t && t.id !== open?.id) setStyle(null);
    setOpenRaw(t);
  };
  const clear = () => {
    setPicks({});
    setText("");
    setView("all");
  };

  const words = [...(["family", "category", "industry", "sub"] as Menu[]).flatMap((m) => (picks[m] ?? []).map((v) => valueLabel(m, v)))];
  const sideOn = words.length > 0;
  const more = MORE.reduce((k, m) => k + (picks[m]?.length ?? 0), 0);
  useAddress(open ? `forms/${templateSlug(open)}` : "forms", open ? { theme: style, pages } : { ...Object.fromEntries(new URLSearchParams(picksToQuery(picks))), view: view === "all" ? null : view, kit: kit?.id, pages: pages === "multi" ? "multi" : null });

  const onPick = (key: string) => {
    if (key === "all") return clear();
    if (key === "kits") return (setPicks({}), setText(""), setView("kits"));
    if (key === "season") return (setPicks({}), setText(""), setView("season"));
    const [m, v] = key.split(":") as [Menu, string];
    const side: Side = m === "family" || m === "category" ? "family" : "industry";
    const rest = { ...picks, [side]: undefined, [INSIDE[side]]: undefined };
    const again = picks[m]?.length === 1 && picks[m]![0] === v;
    // A smaller group let go goes back to the group it's in.
    const parent = again && m === INSIDE[side] ? shownValues(m).find((x) => x.id === v)?.parent : undefined;
    setPicks(again ? { ...rest, ...(parent ? { [side]: [parent] } : {}) } : { ...rest, [m]: [v] });
    if (view === "kits") setView("all");
  };

  const kitHere = view === "all" && !text && picks.industry?.length === 1 && !picks.sub ? kitOf(picks.industry[0]) : undefined;
  const top: Choice[] = [
    { key: "all", label: "All templates", count: TEMPLATES.length, on: view === "all" && !sideOn, icon: <Grid /> },
    { key: "kits", label: "Starter kits", count: KITS.length, on: view === "kits", icon: <Box /> },
    ...(season.length >= MIN_SEASON ? [{ key: "season", label: "Seasonal", count: season.length, on: view === "season" && !sideOn, icon: <Sun /> }] : []),
  ];

  return (
    <>
      <CardStyles />
      <Gallery
        top={top}
        groups={[sideGroup("family", "Category", "Any category", picks, counts), sideGroup("industry", "Industry", "Any industry", picks, counts)]}
        onPick={onPick}
        heading={view === "kits" ? "Starter kits" : words.length ? words.join(", ") : view === "season" ? "Seasonal" : "All templates"}
        count={view === "kits" ? KITS.length : list.length}
        search={view === "kits" ? undefined : { value: text, onChange: setText, placeholder: "Search form templates" }}
        filters={view === "kits" ? undefined : { picked: more, menus: <MoreMenus picks={picks} setPicks={setPicks} counts={counts} />, onClear: () => setPicks({ ...picks, ...Object.fromEntries(MORE.map((m) => [m, undefined])) }) }}
        tools={
          view === "kits" ? null : (
            <>
              <PagesSwitch value={pages} onChange={setPages} />
              <Select<Sort> value={sort} options={SORTS} onChange={setSort} ariaLabel="Sort" className={PICK} down align="right" shown={SORTS.find((s) => s.value === sort)!.label} />
            </>
          )
        }
        actions={
          <>
            <OwnAiButton />
            <Button variant="ghost" icon={<AiMark size={13} />} onClick={() => navigate("forms", "new")}>
              Create with Tia
            </Button>
          </>
        }
      >
        {view === "kits" ? (
          <Tiles list={KITS}>{(k) => <KitTile key={k.id} k={k} onOpen={() => setKit(k)} />}</Tiles>
        ) : list.length ? (
          <>
            {kitHere ? (
              <button type="button" onClick={() => setKit(kitHere)} className="press mb-4 flex w-full items-center gap-3 rounded-[10px] bg-paper px-3.5 py-3 text-left hover:bg-hover focus-visible:shadow-focus">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-card text-body shadow-chip">
                  <Box size={16} />
                </span>
                <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
                  <span className="text-[14px] font-semibold text-ink">{kitHere.name}</span>
                  <span className="text-[13px] text-muted">{listed(kitHere).length} forms</span>
                </span>
                <ChevronRight size={16} className="shrink-0 text-faint" />
              </button>
            ) : null}
            <Tiles key={`${picksToQuery(picks)}:${view}:${sort}:${text}`} list={list} data-pages={pages} style={{ "--fc-height": "264px" } as React.CSSProperties}>
              {(t) => (
                <TemplateTile
                  key={t.id}
                  name={t.name}
                  line={t.blurb}
                  foot={industryLabel(t.industry)}
                  end={
                    <>
                      <span className="fc-o">1 page</span>
                      <span className="fc-m">{cardPages(t)} pages</span>
                    </>
                  }
                  picture={<FormThumb t={t} />}
                  onOpen={() => setOpen(t)}
                />
              )}
            </Tiles>
          </>
        ) : (
          <Empty
            drawing="nomatch"
            title="No matches"
            action={
              <span className="flex max-w-full flex-col items-center gap-3">
                {text.trim() ? <Describe key={text} ws={props.ws} session={props.session} navigate={navigate} seed={text} onPick={setOpen} /> : null}
                <Button variant={text.trim() ? "plain" : "ghost"} onClick={clear}>
                  Clear filters
                </Button>
              </span>
            }
          />
        )}
      </Gallery>
      {kit ? (
        <KitPage k={kit} forms={listed(kit)} pages={pages} {...props} onClose={() => setKit(null)} onPick={(t) => setOpen(t)} />
      ) : null}
      {open ? <FormTemplatePage key={open.id} t={open} pages={pages} setPages={setPages} style={style} setStyle={setStyle} {...props} onClose={() => setOpen(null)} /> : null}
    </>
  );
}
