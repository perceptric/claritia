"use client";

// A campaign's Calendar (docs/social-plan.md, The campaign's calendar): Social's own calendar, holding this campaign.
// Its social posts are the posts in Social, so moving one here moves it there, and its emails, forms and ideas sit
// beside them. It opens on the campaign's own weeks; Other posts shows what else goes out on those days.

import { useState } from "react";
import { isSocialPost, openDay, pieceName, planWeeks } from "@/lib/campaigns/pieces";
import type { Item, Plan } from "@/lib/campaigns/shape";
import { addDays, asPost, dayKey, isoAhead, parseDay, timeOn, type Planned, type Post, type PostsView } from "@/lib/social/shape";
import { Megaphone } from "../../Icons";
import { CalendarBar, daysOf, NARROW, spanTitle, stepTo, titleOf, VIEWS, type View } from "../social/CalendarBar";
import { ListGrid, MonthGrid, SmallMonth, WeekGrid, type GridProps } from "../social/CalendarGrid";
import { pickDay, usePostActions, usePosts, useWidth } from "../social/parts";
import { PlannedPeek } from "../social/PlannedPeek";
import { PostPeek } from "../social/PostPeek";
import { toast } from "../Toaster";
import { ErrorNote, Toggle, type ViewProps } from "../ui";
import { movePiece, PieceMark } from "./pieceParts";

type PlanView = "plan" | View;
const PLAN_VIEW = { value: "plan" as const, label: "Campaign", icon: <Megaphone /> };
const SHOW = { pictures: true, dates: true, best: false };
const EMPTY: PostsView = { channels: [], posts: [], planned: [], pieces: {}, slot: null, media: {} };

export function PlanCalendar({ plan, items, busy, write, ...props }: ViewProps & { plan: Plan; items: Item[]; /** Tia is working. */ busy: boolean; write: (i: Item) => void }) {
  const { sb, ws, navigate } = props;
  const weeks = planWeeks(plan, items);
  const [picked, setView] = useState<PlanView>("plan");
  const view: PlanView = picked === "plan" && !weeks.length ? "month" : picked;
  const [day, setDay] = useState(() => dayKey(openDay(plan, items)));
  const [others, setOthers] = useState(false);
  const [peek, setPeek] = useState<{ id: string; anchor: HTMLElement } | null>(null);
  const [box, width] = useWidth();
  const date = parseDay(day) ?? new Date();
  const days = view === "plan" ? weeks : daysOf(view, date);
  const q = usePosts(props, days[0]!, addDays(days.at(-1)!, 1));
  const act = usePostActions(props);
  const data = q.data ?? EMPTY;
  // Where a dragged piece was let go, until the campaign and its posts are read again.
  const [moved, setMoved] = useState<Record<string, string>>({});
  const [seen, setSeen] = useState([q.data, items] as const);
  if (q.data !== seen[0] || items !== seen[1]) {
    setSeen([q.data, items]);
    setMoved({});
  }

  const own = new Set(items.map((i) => i.ref).filter(Boolean));
  const at = <T extends { id: string }>(x: T, key: keyof T): T => (moved[x.id] ? { ...x, [key]: moved[x.id] } : x);
  const dated = data.posts.filter((p) => p.publish_at && p.status !== "deleted").map((p) => at(p, "publish_at"));
  const posts = dated.filter((p) => own.has(p.id));
  const rest = dated.filter((p) => !own.has(p.id));
  const known = new Set(posts.map((p) => p.id));
  // A piece shows as its post once Social has it; everything else is a piece of the plan.
  const pieces: Planned[] = items.filter((i) => !(isSocialPost(i) && known.has(i.ref))).map((i) => at({ ...i, plan_name: "" }, "goes_out"));
  const marks = new Map(pieces.map((p) => [p.id, p]));
  const shown = [...posts, ...pieces.filter((p) => p.goes_out).map(asPost), ...(others ? rest : [])];
  const undated = pieces.filter((p) => !p.goes_out);
  const openPost = peek ? dated.find((p) => p.id === peek.id) : undefined;
  const openPiece = peek ? marks.get(peek.id) : undefined;

  const go = (d: Date) => {
    setPeek(null);
    setDay(dayKey(d));
  };
  const drop = async (p: Post, to: string, time?: string) => {
    const minutes = String(new Date(p.publish_at!).getMinutes()).padStart(2, "0");
    const when = timeOn(p.publish_at, to, time ? `${time.slice(0, 2)}:${minutes}` : undefined);
    if (!when) return;
    if (!isoAhead(when)) return toast({ text: "Select a time that hasn't passed.", tone: "error" });
    setPeek(null);
    setMoved((m) => ({ ...m, [p.id]: when }));
    const piece = marks.get(p.id);
    if (!(await (piece ? movePiece(sb, ws.id, piece, when) : act.move(p, when)))) setMoved((m) => Object.fromEntries(Object.entries(m).filter(([id]) => id !== p.id)));
  };
  const g: GridProps = {
    days,
    posts: shown,
    channels: new Map(data.channels.map((c) => [c.id, c])),
    media: data.media,
    pieces: data.pieces,
    marks,
    slot: null,
    best: [],
    show: SHOW,
    openId: peek?.id ?? "",
    open: (p, anchor) => setPeek(peek?.id === p.id ? null : { id: p.id, anchor }),
    add: (time) => {
      pickDay(time, plan.id);
      navigate("social", "post/new");
    },
    drop: (p, d, time) => void drop(p, d, time),
  };
  const narrow = width > 0 && width < NARROW;
  const inside = (d: Date) => (!plan.starts_on || dayKey(d) >= plan.starts_on) && (!plan.ends_on || dayKey(d) <= plan.ends_on);
  const grid = () => {
    if (view === "list" || (narrow && view === "week")) return <ListGrid {...g} />;
    if (view === "week") return <WeekGrid {...g} />;
    if (narrow) return <SmallMonth {...g} month={date} picked={day} pick={setDay} />;
    return <MonthGrid {...g} month={date} inside={view === "plan" ? inside : undefined} />;
  };

  return (
    <section ref={box} aria-label="Calendar" className="flex min-w-0 flex-col gap-3">
      <ErrorNote message={act.error || q.error} onClose={act.error ? act.clearError : undefined} onRetry={act.error ? undefined : q.reload} />
      <div className="min-w-0 overflow-hidden rounded-xl bg-card shadow-rest">
        <CalendarBar
          title={view === "plan" ? spanTitle(days) : titleOf(view, date, days)}
          unit={view === "plan" ? undefined : view === "week" ? "week" : "month"}
          step={(n) => go(stepTo(view as View, date, n))}
          today={() => go(new Date())}
          view={view}
          views={weeks.length ? [PLAN_VIEW, ...VIEWS] : VIEWS}
          setView={(v: PlanView) => {
            setPeek(null);
            setView(v);
          }}
        >
          {rest.length ? (
            <span className="mr-2 flex items-center gap-2 text-[13px] text-muted">
              Other posts
              <Toggle label="Other posts" on={others} onChange={setOthers} />
            </span>
          ) : null}
        </CalendarBar>
        <div data-calendar="" className="min-w-0 overflow-x-auto">
          {grid()}
        </div>
      </div>
      {undated.length ? (
        <div role="group" aria-label="No date" className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-[13px] font-medium text-muted">No date</span>
          {undated.map((p) => (
            <button key={p.id} type="button" onClick={(e) => setPeek({ id: p.id, anchor: e.currentTarget })} className="press inline-flex min-h-8 min-w-0 items-center gap-1.5 rounded-sm px-2.5 py-1 text-left text-[13px] break-words text-ink shadow-chip hover:bg-hover focus-visible:shadow-focus">
              <PieceMark piece={p} />
              <span className="min-w-0">{pieceName(p)}</span>
            </button>
          ))}
        </div>
      ) : null}
      {peek && openPost ? <PostPeek key={`${openPost.id}:${openPost.publish_at}`} post={openPost} view={data} anchor={peek.anchor} act={act} navigate={navigate} onClose={() => setPeek(null)} /> : null}
      {peek && openPiece ? (
        <PlannedPeek
          key={`${openPiece.id}:${openPiece.goes_out}`}
          piece={openPiece}
          anchor={peek.anchor}
          busy={busy}
          write={() => {
            setPeek(null);
            write(items.find((i) => i.id === openPiece.id)!);
          }}
          move={(to) => movePiece(sb, ws.id, openPiece, to)}
          navigate={navigate}
          campaign={false}
          onClose={() => setPeek(null)}
        />
      ) : null}
    </section>
  );
}
