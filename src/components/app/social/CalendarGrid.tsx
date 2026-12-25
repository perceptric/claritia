"use client";

// Social › Calendar's grids (docs/social-plan.md), and a campaign's: a month of days and a week by the hour, with every
// post a chip that shows its picture, time and networks, and a campaign's other pieces (`marks`) beside them, dashed
// while they are only an idea. A chip that hasn't gone out drags to another day (or hour) with the mouse,
// or after a short hold on a touch screen; Move in the post's card does the same from the keyboard.

import { DndContext, DragOverlay, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { useEffect, useRef, useState } from "react";
import { pieceName } from "@/lib/campaigns/pieces";
import { bestOn, dayKey, movable, postTitle, type Insights, type Planned, type Post, type PostChannel, type PostMedia, type PostPiece } from "@/lib/social/shape";
import { keyDate } from "@/lib/social/keyDates";
import { CalendarIcon, Clock, Flag, Plus } from "../../Icons";
import { PieceMark, PieceTag } from "../campaigns/pieceParts";
import { Popover } from "../FilterBar";
import { clock, Logos, mediaOfPost, PostPicture, PostStatusIcon } from "./parts";

const DRAG_PX = 5;
const HOLD_MS = 220;
const HOLD_SLOP = 6;
/** Chips a day of the month shows before "2 more". */
const PER_DAY = 3;
const TWO = 2;
const PAD = 2;
const FIRST_HOUR = 7;
const LAST_HOUR = 21;
const hourText = (h: number) => `${String(h).padStart(PAD, "0")}:00`;

export type Show = { pictures: boolean; dates: boolean; best: boolean };
export type GridProps = {
  days: Date[];
  posts: Post[];
  channels: Map<string, PostChannel>;
  media: Record<string, PostMedia>;
  pieces: Record<string, PostPiece>;
  /** The entries in `posts` that are a campaign's planned pieces (asPost), by id. */
  marks?: Map<string, Planned>;
  slot: string | null;
  best: Insights["best_times"];
  show: Show;
  /** The post whose card is open. */
  openId: string;
  open: (p: Post, anchor: HTMLElement) => void;
  add: (at: string) => void;
  /** Moves a post to a day, at an hour in the week. */
  drop: (p: Post, day: string, time?: string) => void;
};
type ChipLook = "card" | "row" | "line";
type ChipProps = Pick<GridProps, "channels" | "media" | "show" | "marks"> & { post: Post; look: ChipLook };

const byTime = (a: Post, b: Post) => a.publish_at!.localeCompare(b.publish_at!);
const postsOn = (posts: Post[], day: string) => posts.filter((p) => dayKey(new Date(p.publish_at!)) === day).sort(byTime);
const edge = (p: Post, mark?: Planned) => (mark?.status === "idea" ? "bg-transparent outline-1 -outline-offset-1 outline-dashed outline-line-strong" : `bg-card outline-none ${p.status === "failed" ? "shadow-[0_0_0_1px_var(--color-rose)]" : p.status === "draft" || p.status === "review" ? "shadow-[0_0_0_1px_var(--color-line-strong)]" : "shadow-rest"}`);

/** What a chip holds. A card has its picture on top, a row beside it, and a line only names the post. */
function ChipBody({ post, look, channels, media, show, marks }: ChipProps) {
  const mark = marks?.get(post.id);
  const m = mediaOfPost(post, media);
  const head = (
    <span className="flex min-w-0 items-center gap-1.5 text-[12px]">
      <span className="font-semibold text-ink tabular-nums">{clock(post.publish_at)}</span>
      <span className="flex h-[14px] min-w-0 flex-1 flex-wrap overflow-hidden">
        {mark ? <PieceMark piece={mark} /> : <Logos post={post} channels={channels} size={14} />}
      </span>
      {mark ? null : <PostStatusIcon status={post.status} />}
    </span>
  );
  if (mark)
    return (
      <span className="block px-2 py-[5px]">
        {head}
        {look === "line" ? null : <span className="mt-0.5 line-clamp-2 text-[12px] leading-4 break-words text-body">{pieceName(mark)}</span>}
      </span>
    );
  const words = <span className="block truncate text-[12px] text-muted">{postTitle(post.text)}</span>;
  if (look === "card" && show.pictures && m)
    return (
      <span className="flex h-full flex-col">
        <span className="relative block min-h-[48px] flex-1">
          <PostPicture media={m} text={post.text} className="absolute inset-0 size-full" />
        </span>
        <span className="block px-2 py-[5px]">{head}</span>
      </span>
    );
  if (look === "line" || !show.pictures)
    return (
      <span className="block px-2 py-[5px]">
        {head}
        {look === "line" ? null : words}
      </span>
    );
  return (
    <span className="flex min-w-0 items-stretch">
      <PostPicture media={m} small className="w-9 shrink-0" />
      <span className="min-w-0 flex-1 px-2 py-1">
        {head}
        {words}
      </span>
    </span>
  );
}

function Chip({ on, open, ...p }: ChipProps & { on: boolean; open: (post: Post, anchor: HTMLElement) => void }) {
  const { post } = p;
  const mark = p.marks?.get(post.id);
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: post.id, disabled: !movable(post), data: { post, look: p.look } });
  return (
    <button
      ref={setNodeRef}
      type="button"
      {...attributes}
      {...listeners}
      aria-roledescription={undefined}
      aria-disabled={undefined}
      aria-describedby={undefined}
      aria-expanded={on}
      data-post={post.id}
      title={post.text}
      onClick={(e) => open(post, e.currentTarget)}
      className={`block w-full min-w-0 shrink-0 overflow-hidden rounded-md text-left transition-[box-shadow,opacity] duration-[150ms] select-none hover:shadow-hover focus-visible:shadow-focus ${on ? "bg-card shadow-picked outline-none" : edge(post, mark)} ${p.look === "card" && p.show.pictures && mediaOfPost(post, p.media) ? "max-h-[150px] min-h-[78px] flex-1" : ""} ${isDragging ? "opacity-35" : ""} ${movable(post) ? "active:cursor-grabbing" : ""}`}
    >
      <ChipBody {...p} />
    </button>
  );
}

function DropCell({ id, label, className, children }: { id: string; label?: string; className: string; children?: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div ref={setNodeRef} role={label ? "group" : undefined} aria-label={label} className={`${className} ${isOver ? "shadow-[inset_0_0_0_2px_var(--color-ink)]" : ""}`}>
      {children}
    </div>
  );
}

/** Dragging for either grid. A cell's id is its day, with an hour after a space in the week. */
function Dnd({ grid, children }: { grid: GridProps; children: React.ReactNode }) {
  const [held, setHeld] = useState<{ post: Post; look: ChipLook; width: number; height: number } | null>(null);
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: DRAG_PX } }), useSensor(TouchSensor, { activationConstraint: { delay: HOLD_MS, tolerance: HOLD_SLOP } }));
  const end = ({ active, over }: DragEndEvent) => {
    setHeld(null);
    const post = active.data.current?.post as Post | undefined;
    if (!post || !over) return;
    const [day, time] = String(over.id).split(" ");
    const was = new Date(post.publish_at!);
    if (day === dayKey(was) && (!time || time === hourText(was.getHours()))) return;
    grid.drop(post, day!, time);
  };
  return (
    <DndContext
      id="social-calendar"
      sensors={sensors}
      onDragStart={({ active }) => {
        const chip = document.querySelector<HTMLElement>(`[data-post="${active.id}"]`);
        setHeld({ ...(active.data.current as { post: Post; look: ChipLook }), width: chip?.offsetWidth ?? 0, height: chip?.offsetHeight ?? 0 });
      }}
      onDragEnd={end}
      onDragCancel={() => setHeld(null)}
    >
      {children}
      <DragOverlay dropAnimation={null} zIndex={60}>
        {held ? (
          <div style={{ width: held.width || undefined, height: held.height || undefined }} className="cursor-grabbing overflow-hidden rounded-md bg-card shadow-float">
            <ChipBody post={held.post} look={held.look} channels={grid.channels} media={grid.media} show={grid.show} marks={grid.marks} />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

const quiet = "press flex w-fit max-w-full min-w-0 items-center gap-1.5 rounded-sm px-1.5 py-1 text-left text-[12px] text-muted outline-none hover:bg-hover hover:text-ink focus-visible:shadow-focus";

function DayHead({ d, muted, today, name, add }: { d: Date; muted: boolean; today: boolean; name: string; add?: () => void }) {
  const first = d.getDate() === 1;
  return (
    <div className="flex min-h-6 min-w-0 flex-wrap items-start gap-x-1.5 @[1080px]:flex-nowrap">
      <span className={`grid h-6 min-w-6 shrink-0 place-content-center rounded-sm px-1 text-[13px] tabular-nums ${today ? "bg-tile font-bold text-ink shadow-picked" : muted ? "text-faint" : "font-semibold text-ink"}`}>{first ? `${d.getDate()} ${d.toLocaleDateString([], { month: "short" })}` : d.getDate()}</span>
      {name ? (
        <span className="order-1 flex min-w-0 basis-full items-start gap-1 px-1 pt-1 text-[12px] leading-4 text-muted @[1080px]:order-none @[1080px]:flex-1 @[1080px]:basis-0 @[1080px]:px-0">
          <Flag size={12} className="mt-0.5 shrink-0" />
          <span className="min-w-0 break-words">{name}</span>
        </span>
      ) : null}
      {add ? (
        <button
          type="button"
          aria-label={`New post on ${d.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })}`}
          title="New post"
          onClick={add}
          className="press ml-auto grid size-6 shrink-0 place-content-center rounded-sm text-muted opacity-0 outline-none group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-hover hover:text-ink focus-visible:opacity-100 focus-visible:shadow-focus"
        >
          <Plus size={14} />
        </button>
      ) : null}
    </div>
  );
}

const longDay = (d: Date) => d.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });

/** A short campaign's weeks are taller, so its calendar isn't a thin strip. */
const FEW_WEEKS = 3;
/** A month: whole weeks from Monday, each row as tall as its fullest day. */
export function MonthGrid({ month, inside = (d) => d.getMonth() === month.getMonth(), ...g }: GridProps & { month: Date; /** The days that count as this page's own; the rest are quiet. */ inside?: (d: Date) => boolean }) {
  const today = dayKey(new Date());
  const slotDay = g.slot ? dayKey(new Date(g.slot)) : "";
  const [more, setMore] = useState<{ day: string; anchor: HTMLElement } | null>(null);
  const weeks = g.days.length / 7;
  return (
    <Dnd grid={g}>
      <div className="@container min-h-full min-w-0 [display:grid]" style={{ gridTemplateRows: `auto repeat(${weeks}, minmax(${weeks <= FEW_WEEKS ? 172 : 120}px, 1fr))`, gridTemplateColumns: "repeat(7, minmax(0, 1fr))" }}>
        {g.days.slice(0, 7).map((d) => (
          <span key={d.getDay()} className="sticky top-0 z-[2] border-b border-line bg-card px-2.5 py-2 text-[12px] font-medium text-muted">
            {d.toLocaleDateString([], { weekday: "short" })}
          </span>
        ))}
        {g.days.map((d, i) => {
          const k = dayKey(d);
          const all = postsOn(g.posts, k);
          const shown = all.length > PER_DAY ? all.slice(0, PER_DAY - 1) : all;
          const look: ChipLook = all.length < TWO ? "card" : all.length === TWO ? "row" : "line";
          const past = k < today;
          const best = g.show.best && !past && !all.length && k !== slotDay ? bestOn(d, g.best).filter((h) => k > today || h > new Date().getHours()) : [];
          return (
            <DropCell key={k} id={k} label={longDay(d)} className={`group flex min-w-0 flex-col gap-1.5 border-line-light p-1.5 ${i % 7 ? "border-l" : ""} ${i >= 7 ? "border-t" : ""} ${past || !inside(d) ? "bg-paper" : ""}`}>
              <DayHead d={d} muted={!inside(d)} today={k === today} name={g.show.dates ? keyDate(k) : ""} add={past ? undefined : () => g.add(`${k}T${best.length ? hourText(best[0]!) : "09:00"}`)} />
              {shown.map((p) => (
                <Chip key={p.id} post={p} look={look} channels={g.channels} media={g.media} show={g.show} marks={g.marks} on={g.openId === p.id} open={g.open} />
              ))}
              {all.length > shown.length ? (
                <button type="button" aria-haspopup="dialog" onClick={(e) => setMore({ day: k, anchor: e.currentTarget })} className={quiet}>
                  {`${all.length - shown.length} more`}
                </button>
              ) : null}
              {slotDay === k ? <SlotButton slot={g.slot!} add={g.add} /> : null}
              {best.map((h) => (
                <button key={h} type="button" title="Best time to post" onClick={() => g.add(`${k}T${hourText(h)}`)} className={quiet}>
                  <Clock size={12} />
                  <span className="min-w-0 tabular-nums">{`Best ${hourText(h)}`}</span>
                </button>
              ))}
            </DropCell>
          );
        })}
      </div>
      {more ? (
        <Popover anchor={more.anchor} onClose={() => setMore(null)} width={264}>
          <div className="flex flex-col gap-1.5 p-2">
            <span className="px-1 py-0.5 text-[13px] font-semibold text-ink">{longDay(new Date(`${more.day}T12:00`))}</span>
            {postsOn(g.posts, more.day).map((p) => (
              <button key={p.id} type="button" title={p.text} onClick={() => { const a = more.anchor; setMore(null); g.open(p, a); }} className={`block w-full min-w-0 overflow-hidden rounded-md text-left hover:shadow-hover focus-visible:shadow-focus ${edge(p, g.marks?.get(p.id))}`}>
                <ChipBody post={p} look="row" channels={g.channels} media={g.media} show={g.show} marks={g.marks} />
              </button>
            ))}
          </div>
        </Popover>
      ) : null}
    </Dnd>
  );
}

function SlotButton({ slot, add }: { slot: string; add: (at: string) => void }) {
  return (
    <button type="button" title="Next available slot" onClick={() => add(slot)} className="press flex w-fit max-w-full min-w-0 items-center gap-1.5 rounded-sm bg-signal-soft px-2 py-1 text-left text-[12px] font-medium text-signal-text outline-none hover:bg-signal-mid focus-visible:shadow-focus">
      <CalendarIcon size={12} />
      <span className="min-w-0 tabular-nums">{`Free ${clock(slot)}`}</span>
    </button>
  );
}

/** A week by the hour. Hours nobody posts in stay thin; an hour with posts grows to hold them. */
export function WeekGrid(g: GridProps) {
  const now = new Date();
  const today = dayKey(now);
  const hourOf = (p: Post) => new Date(p.publish_at!).getHours();
  const used = g.posts.filter((p) => g.days.some((d) => dayKey(d) === dayKey(new Date(p.publish_at!)))).map(hourOf);
  const slotAt = g.slot ? new Date(g.slot) : null;
  const from = Math.min(FIRST_HOUR, ...used);
  const to = Math.max(LAST_HOUR, ...used);
  const hours = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  return (
    <Dnd grid={g}>
      <div className="min-w-[860px] [display:grid]" style={{ gridTemplateColumns: "56px repeat(7, minmax(0, 1fr))" }}>
        <span className="sticky top-0 left-0 z-[3] border-b border-line bg-card" />
        {g.days.map((d) => {
          const k = dayKey(d);
          const name = g.show.dates ? keyDate(k) : "";
          return (
            <div key={k} className="sticky top-0 z-[2] flex min-w-0 flex-col gap-0.5 border-b border-l border-line border-l-line-light bg-card px-2.5 py-2">
              <span className="flex items-center gap-1.5 text-[12px] font-medium text-muted">
                {d.toLocaleDateString([], { weekday: "short" })}
                <span className={`grid h-6 min-w-6 place-content-center rounded-sm px-1 text-[14px] tabular-nums ${k === today ? "bg-tile font-bold text-ink shadow-picked" : "font-semibold text-ink"}`}>{d.getDate()}</span>
              </span>
              {name ? (
                <span className="flex min-w-0 items-start gap-1 text-[12px] leading-4 text-muted">
                  <Flag size={12} className="mt-0.5" />
                  <span className="min-w-0 break-words">{name}</span>
                </span>
              ) : null}
            </div>
          );
        })}
        {hours.map((h) => (
          <div key={h} className="contents">
            <span className="sticky left-0 z-[1] border-b border-line-light bg-card pt-1.5 pr-2 text-right text-[12px] text-faint tabular-nums">{hourText(h)}</span>
            {g.days.map((d) => {
              const k = dayKey(d);
              const here = postsOn(g.posts, k).filter((p) => hourOf(p) === h);
              const past = k < today || (k === today && h < now.getHours());
              const free = slotAt && dayKey(slotAt) === k && slotAt.getHours() === h;
              const best = g.show.best && !past && !here.length && !free && bestOn(d, g.best).includes(h);
              return (
                <DropCell key={k} id={`${k} ${hourText(h)}`} className={`group relative flex min-h-[46px] min-w-0 flex-col gap-1.5 border-b border-l border-line-light p-1 ${past ? "bg-paper" : ""}`}>
                  {past || here.length ? null : (
                    <button type="button" aria-label={`New post on ${longDay(d)} at ${hourText(h)}`} onClick={() => g.add(`${k}T${hourText(h)}`)} className="absolute inset-1 grid place-content-center rounded-sm text-muted opacity-0 outline-none group-hover:opacity-100 hover:bg-hover focus-visible:opacity-100 focus-visible:shadow-focus">
                      {best || free ? null : <Plus size={14} />}
                    </button>
                  )}
                  {here.map((p) => (
                    <Chip key={p.id} post={p} look={here.length > 1 ? "row" : "card"} channels={g.channels} media={g.media} show={g.show} marks={g.marks} on={g.openId === p.id} open={g.open} />
                  ))}
                  {free ? <SlotButton slot={g.slot!} add={g.add} /> : null}
                  {best ? (
                    <span className="pointer-events-none flex min-w-0 items-center gap-1.5 px-1.5 py-1 text-[12px] text-muted">
                      <Clock size={12} />
                      Best time
                    </span>
                  ) : null}
                </DropCell>
              );
            })}
          </div>
        ))}
      </div>
    </Dnd>
  );
}

/** The month on a phone: a dot per post under each number, and the picked day's posts beneath. */
export function SmallMonth({ month, picked, pick, ...g }: GridProps & { month: Date; picked: string; pick: (day: string) => void }) {
  const today = dayKey(new Date());
  const here = postsOn(g.posts, picked);
  const at = new Date(`${picked}T12:00`);
  return (
    <div className="flex min-w-0 flex-col">
      <div className="grid grid-cols-7 border-b border-line px-2 py-2">
        {g.days.slice(0, 7).map((d) => (
          <span key={d.getDay()} className="pb-1 text-center text-[12px] text-muted">
            {d.toLocaleDateString([], { weekday: "narrow" })}
          </span>
        ))}
        {g.days.map((d) => {
          const k = dayKey(d);
          const posts = postsOn(g.posts, k);
          return (
            <button key={k} type="button" aria-pressed={k === picked} aria-label={`${longDay(d)}, ${posts.length} ${posts.length === 1 ? "post" : "posts"}`} onClick={() => pick(k)} className={`flex h-12 flex-col items-center justify-center gap-1 rounded-md text-[14px] tabular-nums outline-none focus-visible:shadow-focus ${k === picked ? "bg-tile font-semibold text-ink shadow-picked" : d.getMonth() === month.getMonth() ? "text-ink" : "text-faint"} ${k === today ? "font-bold" : ""}`}>
              {d.getDate()}
              <span className="flex h-1.5 gap-0.5">
                {posts.slice(0, PER_DAY).map((p) => (
                  <span key={p.id} className={`size-1.5 rounded-full ${p.status === "failed" ? "bg-rose" : p.status === "draft" || p.status === "review" ? "bg-butter" : p.status === "scheduled" ? "bg-sky" : "bg-line-strong"}`} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <DayList day={at} posts={here} g={g} />
    </div>
  );
}

/** One day's posts as rows: the date, then each post with its picture, words, networks and status. */
function DayList({ day, posts, g }: { day: Date; posts: Post[]; g: GridProps }) {
  const k = dayKey(day);
  const name = g.show.dates ? keyDate(k) : "";
  const past = k < dayKey(new Date());
  return (
    <section aria-label={longDay(day)} data-day={k} className="flex min-w-0 flex-col border-b border-line-light last:border-b-0">
      <h3 className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 px-4 pt-4 pb-2 text-[14px] font-semibold text-ink md:px-6">
        {day.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })}
        {name ? (
          <span className="flex items-center gap-1 text-[13px] font-normal text-muted">
            <Flag size={12} />
            {name}
          </span>
        ) : null}
        <span className="flex-1" />
        {past ? null : (
          <button type="button" aria-label={`New post on ${longDay(day)}`} title="New post" onClick={() => g.add(`${k}T09:00`)} className="press grid size-7 place-content-center rounded-sm text-muted outline-none hover:bg-hover hover:text-ink focus-visible:shadow-focus">
            <Plus size={14} />
          </button>
        )}
      </h3>
      {posts.length ? (
        <ul className="flex min-w-0 flex-col pb-2">
          {posts.map((p) => {
            const mark = g.marks?.get(p.id);
            return (
            <li key={p.id} className="min-w-0">
              <button type="button" data-post={p.id} aria-expanded={g.openId === p.id} onClick={(e) => g.open(p, e.currentTarget)} className="flex w-full min-w-0 items-center gap-3 px-4 py-2 text-left outline-none hover:bg-hover focus-visible:shadow-focus md:px-6">
                {!g.show.pictures ? null : mark ? <span className={`grid size-11 shrink-0 place-content-center rounded-md ${mark.status === "idea" ? "outline-1 -outline-offset-1 outline-line-strong outline-dashed" : "shadow-chip"}`}><PieceMark piece={mark} size={18} /></span> : <PostPicture media={mediaOfPost(p, g.media)} small className="size-11 shrink-0 rounded-md" />}
                <span className="w-10 shrink-0 text-[13px] font-semibold text-ink tabular-nums">{clock(p.publish_at)}</span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-[14px] leading-[20px] break-words text-body">{mark ? pieceName(mark) : p.text.trim() || postTitle(p.text)}</span>
                  <span className="flex min-w-0 flex-wrap items-center gap-x-2 text-[12px] text-muted">
                    {mark && !g.show.pictures ? <PieceMark piece={mark} /> : <Logos post={p} channels={g.channels} size={14} />}
                    {mark?.plan_name ?? g.pieces[p.id]?.plan_name ?? ""}
                  </span>
                </span>
                {mark ? <PieceTag status={mark.status} /> : <PostStatusIcon status={p.status} size={15} />}
              </button>
            </li>
            );
          })}
        </ul>
      ) : (
        <p className="px-4 pb-4 text-[13px] text-muted md:px-6">No posts.</p>
      )}
    </section>
  );
}

/** The month as a list: each day with posts, today and the next free slot. */
export function ListGrid(g: GridProps) {
  const days = g.days.filter((d) => postsOn(g.posts, dayKey(d)).length);
  const box = useRef<HTMLDivElement>(null);
  const month = dayKey(g.days[0]!);
  // This month opens on today, with the days behind it above.
  useEffect(() => {
    const today = dayKey(new Date());
    const next = [...(box.current?.querySelectorAll<HTMLElement>("[data-day]") ?? [])].find((el) => el.dataset.day! >= today);
    if (next?.previousElementSibling) next.scrollIntoView({ block: "start" });
  }, [month]);
  if (!days.length) return <p className="px-4 py-6 text-[13px] text-muted md:px-6">No posts.</p>;
  return (
    <div ref={box} className="mx-auto max-w-[860px] min-w-0 pb-6">
      {days.map((d) => (
        <DayList key={dayKey(d)} day={d} posts={postsOn(g.posts, dayKey(d))} g={g} />
      ))}
    </div>
  );
}
