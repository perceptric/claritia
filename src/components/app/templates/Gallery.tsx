"use client";

// The layout both sections of Templates share (docs/templates-page.md): what to browse in a list on the left, each
// choice with how many templates it holds; on the right one bar with what's shown, the search and the section's own
// tools, then the cards. The cards come in as the page is scrolled. Under 1,024 px the list becomes two menus in the
// bar. The card is TemplateTile (Tile.tsx).

import { Fragment, useEffect, useRef, useState } from "react";
import { Funnel } from "../../Icons";
import { SearchBox } from "../emails/ListBar";
import { FieldName } from "../fieldIcons";
import { Select } from "../Select";
import { Button, Page, PageAside } from "../ui";

export type Choice = { key: string; label: string; count: number; on: boolean; icon?: React.ReactNode; /** What a picked choice splits into. */ inside?: Choice[] };
export type ChoiceGroup = { label: string; /** What the menu says with nothing picked. */ any: string; choices: Choice[] };

/** How many of a long group show before "Show more". */
const FIRST = 12;
const MENU = "press inline-flex h-[34px] shrink-0 items-center gap-1.5 rounded-md bg-card px-3 text-[14px] text-body shadow-outline hover:text-ink";
const n = (x: number) => x.toLocaleString("en-US");

function Row({ c, onPick, deep = false }: { c: Choice; onPick: (key: string) => void; deep?: boolean }) {
  return (
    <button
      type="button"
      data-choice={c.key}
      aria-pressed={c.on}
      onClick={() => onPick(c.key)}
      className={`flex min-h-[32px] w-full items-center gap-2 rounded-sm py-1.5 pr-2.5 text-left text-[14px] transition-colors duration-[120ms] focus-visible:shadow-focus ${deep ? "pl-8" : "pl-2.5"} ${c.on ? "bg-chip font-semibold text-ink" : "font-medium text-body hover:bg-hover hover:text-ink"}`}
    >
      {c.icon ? <span className={`flex shrink-0 [&_svg]:size-[15px] ${c.on ? "text-ink" : "text-muted"}`}>{c.icon}</span> : null}
      <span className="min-w-0 flex-1 break-words">{c.label}</span>
      <span className="text-[13px] font-normal text-muted tabular-nums">{n(c.count)}</span>
    </button>
  );
}

function Group({ g, onPick }: { g: ChoiceGroup; onPick: (key: string) => void }) {
  const [all, setAll] = useState(false);
  const long = g.choices.length > FIRST + 2;
  // A picked choice always shows, however far down it is.
  const shown = long && !all ? g.choices.filter((c, i) => i < FIRST || c.on || c.inside?.some((x) => x.on)) : g.choices;
  return (
    <div role="group" aria-label={g.label} className="flex flex-col gap-0.5">
      <div className="mx-2.5 mt-3 border-t border-line pt-4 pb-1.5">
        <FieldName className="font-semibold! text-ink!">{g.label}</FieldName>
      </div>
      {shown.map((c) => (
        <Fragment key={c.key}>
          <Row c={c} onPick={onPick} />
          {c.inside?.map((x) => <Row key={x.key} c={x} onPick={onPick} deep />)}
        </Fragment>
      ))}
      {long ? (
        <button type="button" onClick={() => setAll(!all)} className="min-h-8 rounded-sm py-1.5 pl-2.5 text-left text-[13px] font-medium text-muted hover:bg-hover hover:text-ink focus-visible:shadow-focus">
          {all ? "Show fewer" : `Show all ${n(g.choices.length)}`}
        </button>
      ) : null}
    </div>
  );
}

/** One group as a menu, where the list has no room. The first choices (All templates, Starter kits) head the first one. */
function GroupMenu({ g, top = [], onPick }: { g: ChoiceGroup; top?: Choice[]; onPick: (key: string) => void }) {
  const on = g.choices.find((c) => c.on || c.inside?.some((x) => x.on)) ?? top.find((c) => c.on);
  const options = [
    ...top.map((c) => ({ value: c.key, label: c.label })),
    ...(top.length ? [] : [{ value: "", label: g.any }]),
    ...g.choices.map((c) => ({ value: c.key, label: `${c.label} (${n(c.count)})`, ...(top.length ? { group: g.label } : {}) })),
  ];
  // Any of them: the picked one again lets go of it.
  return <Select<string> ariaLabel={g.label} value={on?.key ?? ""} options={options} onChange={(v) => onPick(v || (on?.key ?? ""))} down menuWidth={240} className={`${MENU} ${on && !top.includes(on) ? "text-ink shadow-picked" : ""}`} shown={on?.label ?? g.any} />;
}

export function Gallery({
  top,
  groups,
  onPick,
  heading,
  count,
  search,
  tools,
  filters,
  actions,
  children,
}: {
  /** Above the groups: All templates, then what isn't a filter (Starter kits, In season). */
  top: Choice[];
  groups: [ChoiceGroup, ChoiceGroup];
  onPick: (key: string) => void;
  /** What the cards are, in words, and how many. */
  heading: string;
  count: number;
  search?: { value: string; onChange: (v: string) => void; placeholder: string };
  tools?: React.ReactNode;
  /** More menus, behind a Filters button: how many are picked, and whether they start open. */
  filters?: { picked: number; menus: React.ReactNode; onClear: () => void };
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(!!filters?.picked);
  return (
    <PageAside
      aside={
        <nav aria-label="Browse templates" className="hidden w-64 shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-line px-2 pt-3 pb-6 [scrollbar-width:thin] lg:flex">
          {top.map((c) => (
            <Row key={c.key} c={c} onPick={onPick} />
          ))}
          {groups.map((g) => (
            <Group key={g.label} g={g} onPick={onPick} />
          ))}
        </nav>
      }
    >
      <Page title="Templates" flush actions={actions}>
        <div className="sticky top-0 z-10 border-b border-line bg-card">
          <div className="flex min-h-12 flex-wrap items-center gap-2 px-4 py-2 md:px-5">
            <span className="flex flex-wrap gap-2 lg:hidden">
              <GroupMenu g={groups[0]} top={top} onPick={onPick} />
              <GroupMenu g={groups[1]} onPick={onPick} />
            </span>
            <h2 className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-[16px] font-bold tracking-[-0.018em] text-ink max-lg:sr-only">
              {heading}
              <span role="status" className="text-[13px] font-normal tracking-normal text-muted tabular-nums">
                {n(count)}
              </span>
            </h2>
            <span className="flex-1" />
            {tools ? <span className="flex flex-wrap items-center gap-2 max-sm:hidden">{tools}</span> : null}
            {filters ? (
              <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`${MENU} ${filters.picked ? "text-ink shadow-picked" : ""}`}>
                <Funnel size={14} />
                Filters
                {filters.picked ? <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brand px-[5px] text-[11px] text-on-brand tabular-nums">{filters.picked}</span> : null}
              </button>
            ) : null}
            {search ? (
              <span className="flex min-w-0 max-lg:order-first max-lg:w-full max-lg:[&>label]:max-w-none max-lg:[&>label]:flex-1">
                <SearchBox {...search} />
              </span>
            ) : null}
          </div>
          {filters && open ? (
            <div role="group" aria-label="Filters" className="flex flex-wrap items-center gap-2 px-4 pb-2.5 md:px-5">
              {/* On a phone the section's tools move in here. */}
              {tools ? <span className="flex flex-wrap items-center gap-2 sm:hidden">{tools}</span> : null}
              {filters.menus}
              {filters.picked ? (
                <Button size="sm" variant="plain" onClick={filters.onClear}>
                  Clear
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="p-4 md:p-5">{children}</div>
      </Page>
    </PageAside>
  );
}

const BATCH = 40;
/** How far above the end of the cards the next ones come in. */
const AHEAD = "1400px";

/** The cards, in rows that fit the room, more of them as the end comes near. `key` it by what's picked, so a new pick starts at its first cards. */
export function Tiles<T>({ list, children, ...attrs }: { list: T[]; children: (t: T) => React.ReactNode } & Omit<React.HTMLAttributes<HTMLDivElement>, "children">) {
  const [shown, setShown] = useState(BATCH);
  const end = useRef<HTMLSpanElement>(null);
  const more = shown < list.length;
  useEffect(() => {
    const el = end.current;
    if (!more || !el) return;
    const seen = new IntersectionObserver((xs) => xs.some((x) => x.isIntersecting) && setShown((s) => s + BATCH));
    seen.observe(el);
    return () => seen.disconnect();
  }, [more, shown]);
  return (
    <div {...attrs} className="relative grid grid-cols-[repeat(auto-fill,minmax(min(240px,100%),1fr))] gap-4">
      {list.slice(0, shown).map(children)}
      {more ? <span ref={end} aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0" style={{ height: AHEAD }} /> : null}
    </div>
  );
}

/** Keeps the address in step with what's picked and open, without a step in the browser's history. */
export function useAddress(path: string, query: Record<string, string | null | undefined>) {
  const q = new URLSearchParams(Object.entries(query).filter((x): x is [string, string] => !!x[1])).toString();
  const at = `/templates/${path}${q ? `?${q}` : ""}`;
  useEffect(() => {
    window.history.replaceState(null, "", at);
  }, [at]);
}
