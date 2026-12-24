"use client";

// The pieces skills share in the app (docs/tia-skills-plan.md Parts 3 and 5): the list, each group's icon in its hue,
// the / menu in every Tia box, and the cards on a new chat. Skills' text stays on the server; the app gets their
// names, what they're for and whether they can be used.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  GROUPS,
  matchSkills,
  type SkillGroup,
  type SkillMeta,
} from "@/lib/agent/skills/format";
import type { Hue } from "@/lib/nav";
import {
  BarChart,
  Box,
  Mail,
  Megaphone,
  Pencil,
  Target,
  Wand,
} from "../../Icons";
import { HUE_TEXT, HueTile } from "../Hue";
import { getJson, useQuery, type ViewProps } from "../ui";
import { SkillFigure } from "./Figure";
import { menuPlace, MENU_MAX } from "./menuPlace";
import { hasFigure } from "./figures";

export type SkillItem = SkillMeta & { usable: boolean };

export const skillsKey = (ws: string) => `tia_skills:${ws}`;

/** Every skill the person can see, loaded once and kept for five minutes. */
export function useSkills(
  session: ViewProps["session"],
  ws: string,
  on = true,
) {
  return useQuery<SkillItem[]>(
    on ? skillsKey(ws) : null,
    () =>
      getJson<{ skills: SkillItem[] }>(
        session,
        `/api/skills?workspaceId=${ws}`,
      ).then((r) => r.skills),
    { staleMs: 300_000 },
  );
}

const LOOK: Record<
  SkillGroup | "own",
  { hue: Hue; icon: (size: number) => React.ReactNode }
> = {
  leads: { hue: "sage", icon: (s) => <Target size={s} /> },
  email: { hue: "amber", icon: (s) => <Mail size={s} /> },
  campaigns: { hue: "pink", icon: (s) => <Megaphone size={s} /> },
  writing: { hue: "orange", icon: (s) => <Pencil size={s} /> },
  results: { hue: "cyan", icon: (s) => <BarChart size={s} /> },
  helpers: { hue: "lilac", icon: (s) => <Wand size={s} /> },
  own: { hue: "gray", icon: (s) => <Box size={s} /> },
};
export const lookOf = (g: SkillGroup | "own") => LOOK[g] ?? LOOK.own;

/** A skill's group icon in its hue: bare, for chips and menu rows. */
export function SkillGlyph({
  group,
  size = 14,
}: {
  group: SkillGroup | "own";
  size?: number;
}) {
  const l = lookOf(group);
  return (
    <span className={`inline-flex shrink-0 ${HUE_TEXT[l.hue]}`}>
      {l.icon(size)}
    </span>
  );
}

/** A skill's group icon on its hue's tile: for cards and the Skills page. */
export function SkillTile({
  group,
  size = 32,
}: {
  group: SkillGroup | "own";
  size?: number;
}) {
  const l = lookOf(group);
  return (
    <HueTile hue={l.hue} size={size}>
      {l.icon(Math.round(size * 0.5))}
    </HueTile>
  );
}

const SpeedTag = ({ speed }: { speed: SkillMeta["speed"] }) => (
  <span className="shrink-0 rounded-sm bg-paper-deep px-1.5 py-0.5 text-[12px] font-medium text-muted">
    {speed === "deep" ? "Deep" : "Quick"}
  </span>
);

/** Why a skill can't be picked yet, or "" when it can. */
export const whyNot = (s: SkillItem) =>
  s.usable
    ? ""
    : !s.ready
      ? "Coming soon"
      : s.needs === "capybaroar"
        ? "Connect social"
        : s.needs === "arrowsterr"
          ? "Connect blog"
          : "Coming soon";

/**
 * The / menu (Part 3.1): what's typed after / filters it, ↑ and ↓ move, Enter or Tab picks, Esc closes. The person's
 * own skills first, then Claritia's; ones that can't be used yet show why and can't be picked.
 */
export function useSlashMenu(
  skills: SkillItem[],
  query: string | null,
  onPick: (s: SkillItem) => void,
) {
  const [at, setAt] = useState(0);
  const [shut, setShut] = useState<string | null>(null);
  const list = useMemo(
    () => (query === null ? [] : matchSkills(skills, query)),
    [skills, query],
  );
  const open = query !== null && shut !== query;
  // A new filter starts at the top.
  const [lastQuery, setLastQuery] = useState(query);
  if (lastQuery !== query) {
    setLastQuery(query);
    setAt(0);
  }
  const pickable = (i: number) => !!list[i]?.usable;
  const move = (dir: 1 | -1) => {
    if (!list.length) return;
    let i = at;
    for (let n = 0; n < list.length; n++) {
      i = (i + dir + list.length) % list.length;
      if (pickable(i)) break;
    }
    setAt(i);
  };
  /** True when the key was the menu's. */
  const onKey = (e: React.KeyboardEvent): boolean => {
    if (!open) return false;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      move(e.key === "ArrowDown" ? 1 : -1);
      return true;
    }
    if ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab") {
      const s = list[at];
      if (!s) return false;
      e.preventDefault();
      if (s.usable) onPick(s);
      return true;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      setShut(query);
      return true;
    }
    return false;
  };
  return { open, list, at, setAt, onKey };
}

/** The top and bottom of what clips an element on screen: its nearest scrolling ancestor, within the window. */
function clipOf(el: HTMLElement): [number, number] {
  let top = 0;
  let bottom = window.innerHeight;
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if (o === "auto" || o === "scroll" || o === "hidden") {
      const r = p.getBoundingClientRect();
      top = Math.max(top, r.top);
      bottom = Math.min(bottom, r.bottom);
      break;
    }
  }
  return [top, bottom];
}

export function SlashMenu({
  menu,
  onPick,
  className = "",
}: {
  menu: ReturnType<typeof useSlashMenu>;
  onPick: (s: SkillItem) => void;
  className?: string;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ below: boolean; max: number }>({
    below: false,
    max: MENU_MAX,
  });
  // Keep the lit row in view by scrolling the list alone; scrollIntoView would scroll the page under it too.
  useEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector<HTMLElement>(`[data-at="${menu.at}"]`);
    if (!list || !row) return;
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
    else if (
      row.offsetTop + row.offsetHeight >
      list.scrollTop + list.clientHeight
    )
      list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
  }, [menu.at]);
  // Open on the side of the box with room, inside whatever clips it (the page's scroll area, the window), so the
  // menu is never cut off under the header.
  useLayoutEffect(() => {
    const el = boxRef.current;
    const box = el?.parentElement;
    if (!el || !box) return;
    const fit = () => {
      const r = box.getBoundingClientRect();
      const [top, bottom] = clipOf(box);
      setPlace(menuPlace(r.top - top, bottom - r.bottom));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [menu.open]);
  if (!menu.open) return null;
  const own = menu.list.filter((s) => s.scope !== "system");
  const ours = menu.list.filter((s) => s.scope === "system");
  const lit = menu.list[menu.at];
  const row = (s: SkillItem) => {
    const i = menu.list.indexOf(s);
    const why = whyNot(s);
    return (
      <li key={s.key} data-at={i}>
        <button
          type="button"
          role="option"
          aria-selected={i === menu.at}
          aria-disabled={!!why}
          onMouseEnter={() => menu.setAt(i)}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => (why ? undefined : onPick(s))}
          className={`flex min-h-9 w-full min-w-0 items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-[13px] ${i === menu.at ? "bg-hover" : ""} ${why ? "cursor-default text-faint" : "text-ink"}`}
        >
          <SkillGlyph group={s.group} />
          <span className="min-w-0 flex-1 break-words">{s.title}</span>
          {why ? (
            <span className="shrink-0 text-[12px] text-faint">{why}</span>
          ) : (
            <SpeedTag speed={s.speed} />
          )}
        </button>
      </li>
    );
  };
  const head = (label: string) => (
    <li className="px-2.5 pt-2 pb-1 text-[12px] text-faint">{label}</li>
  );
  return (
    <div
      ref={boxRef}
      role="listbox"
      aria-label="Skills"
      style={{ maxHeight: place.max }}
      className={`anim-rise-sm absolute inset-x-0 z-40 flex min-w-0 overflow-hidden rounded-xl bg-card shadow-menu ${place.below ? "top-full mt-2" : "bottom-full mb-2"} ${className}`}
    >
      <ul
        ref={listRef}
        className="relative min-w-0 flex-1 overflow-y-auto p-1.5"
      >
        {menu.list.length ? (
          <>
            {own.length ? head("Your skills") : null}
            {own.map(row)}
            {ours.length ? head("Claritia skills") : null}
            {ours.map(row)}
          </>
        ) : (
          <li className="px-2.5 py-2 text-[13px] text-muted">
            No matching skills.
          </li>
        )}
      </ul>
      {lit ? (
        <div className="hidden w-[240px] shrink-0 flex-col gap-2 border-l border-line p-3.5 md:flex">
          <SkillTile group={lit.group} size={28} />
          <p className="text-[13px] font-semibold break-words text-ink">
            {lit.title}
          </p>
          <p
            className="line-clamp-5 text-[13px] leading-relaxed text-muted"
            title={lit.description}
          >
            {lit.description}
          </p>
          <p className="text-[12px] text-faint">
            {lit.speed === "deep" ? "Deep" : "Quick"} · {lit.result}
          </p>
        </div>
      ) : null}
    </div>
  );
}

/** The skills a new chat suggests first, until a team's own use picks them (Part 3.2). */
export const POPULAR = [
  "plan-a-campaign",
  "write-an-email",
  "build-a-lead-form",
  "how-did-it-do",
  "fix-low-opens",
  "launch-an-event",
];

/** Cards on a new chat: a switch of groups and their skills; a click picks the skill and starts the words. */
export function SkillCards({
  skills,
  onPick,
  className = "",
}: {
  skills: SkillItem[];
  onPick: (s: SkillItem) => void;
  className?: string;
}) {
  const tabs = [
    { key: "popular", label: "Popular" },
    ...GROUPS.filter((g) => skills.some((s) => s.group === g.key && s.usable)),
  ];
  const [tab, setTab] = useState("popular");
  const shown = (
    tab === "popular"
      ? POPULAR.map((slug) => skills.find((s) => s.slug === slug)).filter(
          (s): s is SkillItem => !!s,
        )
      : skills.filter((s) => s.group === tab)
  )
    .filter((s) => s.usable)
    .slice(0, 6);
  if (!skills.length) return null;
  return (
    <div className={`flex w-full min-w-0 flex-col gap-3 ${className}`}>
      <div
        role="tablist"
        aria-label="Skill groups"
        className="flex min-w-0 flex-wrap justify-center gap-1"
      >
        {tabs.map((g) => (
          <button
            key={g.key}
            type="button"
            role="tab"
            aria-selected={tab === g.key}
            onClick={() => setTab(g.key)}
            className={`press h-7 rounded-sm px-2.5 text-[13px] font-medium transition-colors duration-[120ms] focus-visible:shadow-focus ${tab === g.key ? "bg-tile text-ink shadow-tile" : "text-muted hover:bg-hover hover:text-ink"}`}
          >
            {g.label}
          </button>
        ))}
      </div>
      <ul className="grid min-w-0 grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((s) => (
          <li key={s.key} className="min-w-0">
            <SkillCard s={s} onClick={() => onPick(s)} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SkillCard({
  s,
  onClick,
  compact = false,
}: {
  s: SkillItem;
  onClick: () => void;
  compact?: boolean;
}) {
  const why = whyNot(s);
  return (
    <button
      type="button"
      onClick={onClick}
      className={`press flex h-full w-full min-w-0 flex-col gap-2 rounded-xl bg-card p-3.5 text-left shadow-rest transition-shadow duration-[150ms] hover:shadow-hover focus-visible:shadow-focus ${compact ? "" : "min-h-[132px]"}`}
    >
      {!compact && hasFigure(s.slug) ? (
        <span className="-mx-1.5 -mt-1.5 mb-1 flex justify-center rounded-lg bg-paper">
          <span className="block w-[150px]">
            <SkillFigure slug={s.slug} />
          </span>
        </span>
      ) : null}
      <span className="flex min-w-0 items-center gap-2.5">
        <SkillTile group={s.group} size={28} />
        <span className="min-w-0 flex-1 text-[14px] font-semibold break-words text-ink">
          {s.title}
        </span>
        {why ? (
          <span className="shrink-0 rounded-sm bg-paper-deep px-1.5 py-0.5 text-[12px] font-medium text-faint">
            {why}
          </span>
        ) : null}
      </span>
      <span
        className="line-clamp-2 text-[13px] leading-relaxed text-muted"
        title={s.description}
      >
        {s.description}
      </span>
      <span className="mt-auto text-[12px] text-faint">
        {s.speed === "deep" ? "Deep" : "Quick"} · {s.result}
      </span>
    </button>
  );
}
