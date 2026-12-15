"use client";

// Grow › RSS to email (docs/transactional-newsletter-v4-plan.md K18): each new post in a feed, or a digest on set days,
// becomes a post of this newsletter. The worker checks every 15 minutes (worker-intel/jobs/rss.ts).

import { useMemo, useState } from "react";
import { Lock, Pause, Pencil, Play, Plus, Trash } from "../../../Icons";
import { askConfirm } from "../../Dialogs";
import { Sheet } from "../../Sheet";
import { Select } from "../../Select";
import { toast } from "../../Toaster";
import { ClockPick, ZonePicker } from "../../meetings/HoursEditor";
import { Badge, Button, Checkbox, ErrorNote, errorText, Field, IconButton, Input, invalidate, Loading, must, NumberField, Segmented, timeAgo, Toggle, useQuery } from "../../ui";
import { Card } from "../newsletterParts";
import { postsKey, postTitle, type PostRow } from "./data";
import type { ShellProps } from "./Shell";

type Mode = "each" | "digest";
type Part = "title" | "author" | "date" | "categories" | "summary" | "content" | "button";
type FeedPost = { id: string; subject: string; status: string; at: string };
type Feed = {
  id: string;
  url: string;
  name: string | null;
  mode: Mode;
  days: number[];
  at: string;
  tz: string;
  template_email_id: string | null;
  item_fields: Part[];
  categories: string[];
  max_items: number;
  match_tags: boolean;
  auto_send: boolean;
  paused: boolean;
  failures: number;
  last_error: string | null;
  checked_at: string | null;
  items: number;
  waiting: number;
  posts: FeedPost[];
};
type FeedsRead = { allowed: boolean; lock: string; feeds: Feed[] };
type Draft = Omit<Feed, "id" | "name" | "paused" | "failures" | "last_error" | "checked_at" | "items" | "waiting" | "posts">;

const feedsKey = (t: string) => `rss_feeds_read:${t}`;
const NO_TEMPLATE = "";
const MAX_ITEMS = 20;
const HALF_HOURS = 48;
const MINUTES_PER_STEP = 30;
const MINUTES_PER_HOUR = 60;
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const PARTS: { value: Part; label: string }[] = [
  { value: "title", label: "Title" },
  { value: "author", label: "Author" },
  { value: "date", label: "Date" },
  { value: "categories", label: "Categories" },
  { value: "summary", label: "Summary" },
  { value: "content", label: "Full text" },
  { value: "button", label: "Read more button" },
];
const MODES: { value: Mode; label: string }[] = [
  { value: "each", label: "Each post" },
  { value: "digest", label: "Digest" },
];
const CLOCK_DIGITS = 2;
const DEFAULT_ITEMS = 10;
const pad = (x: number) => String(x).padStart(CLOCK_DIGITS, "0");
const CLOCKS = Array.from({ length: HALF_HOURS }, (_, i) => {
  const m = i * MINUTES_PER_STEP;
  const v = `${pad(Math.floor(m / MINUTES_PER_HOUR))}:${pad(m % MINUTES_PER_HOUR)}`;
  return { value: v, label: v };
});
const ownZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
};
const blank = (): Draft => ({ url: "", mode: "each", days: [1], at: "09:00", tz: ownZone(), template_email_id: null, item_fields: ["title", "summary", "button"], categories: [], max_items: DEFAULT_ITEMS, match_tags: false, auto_send: false });
const daysWords = (d: number[]) => (d.length === DAY_NAMES.length ? "every day" : d.map((x) => DAY_NAMES[x]).join(", "));
const feedLine = (f: Feed) => (f.mode === "each" ? "Each new post" : `Digest, ${daysWords(f.days)} at ${f.at}`) + (f.auto_send ? ", sends itself" : ", as drafts");

export function RssCard(props: ShellProps) {
  const { pub, sb } = props;
  const r = useQuery(feedsKey(pub.topic_id), async () => must(await sb.rpc("rss_feeds_read", { p_topic: pub.topic_id })) as FeedsRead);
  const [editing, setEditing] = useState<Feed | "new" | null>(null);
  const [busy, setBusy] = useState("");
  const d = r.data;

  const act = async (id: string, fn: () => PromiseLike<{ error: { message: string } | null; data: unknown }>, done: string) => {
    setBusy(id);
    try {
      must(await fn());
      invalidate(feedsKey(pub.topic_id));
      toast(done);
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    } finally {
      setBusy("");
    }
  };
  const remove = async (f: Feed) => {
    if (!(await askConfirm("Remove this feed?", { body: f.url, ok: "Remove", danger: true }))) return;
    await act(f.id, () => sb.rpc("rss_feed_delete", { p_id: f.id }), "Feed removed");
  };

  return (
    <Card
      title="RSS to email"
      aside={
        d?.allowed ? (
          <Button size="sm" variant="ghost" onClick={() => setEditing("new")}>
            <Plus size={14} /> Add feed
          </Button>
        ) : null
      }
    >
      {r.error ? <ErrorNote message={r.error} onRetry={r.reload} /> : null}
      {!d && !r.error ? <Loading /> : null}
      {d && !d.allowed ? (
        <p className="flex min-w-0 items-center gap-2 text-[13px] text-muted">
          <Lock size={13} /> <span className="min-w-0 break-words">{d.lock}</span>
        </p>
      ) : null}
      {d?.allowed && !d.feeds.length ? <p className="text-[13px] text-muted">No feeds yet.</p> : null}
      {d?.feeds.length ? (
        <ul className="flex flex-col">
          {d.feeds.map((f) => (
            <li key={f.id} className="flex min-w-0 flex-col gap-1.5 border-t border-line py-2.5 first:border-t-0">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[13.5px] font-medium text-ink" title={f.url}>
                    {f.name || f.url}
                  </span>
                  <span className="text-[12.5px] text-muted">{feedLine(f)}</span>
                </span>
                {f.paused ? <Badge tone="amber">Paused</Badge> : null}
                {f.waiting ? <Badge>{f.waiting} waiting</Badge> : null}
                <IconButton label={f.paused ? "Resume" : "Pause"} onClick={() => void act(f.id, () => sb.rpc("rss_feed_pause", { p_id: f.id, p_paused: !f.paused }), f.paused ? "Feed resumed" : "Feed paused")} disabled={busy === f.id}>
                  {f.paused ? <Play size={14} /> : <Pause size={14} />}
                </IconButton>
                <IconButton label="Edit feed" onClick={() => setEditing(f)}>
                  <Pencil size={14} />
                </IconButton>
                <IconButton label="Remove feed" onClick={() => void remove(f)} disabled={busy === f.id}>
                  <Trash size={14} />
                </IconButton>
              </div>
              {f.last_error ? <p className="text-[12.5px] break-words text-danger">{f.last_error}</p> : null}
              {f.checked_at ? <p className="text-[12px] text-faint">Checked {timeAgo(f.checked_at)}</p> : null}
              {f.posts.length ? (
                <ul className="flex flex-col gap-0.5">
                  {f.posts.map((p) => (
                    <li key={p.id} className="flex min-w-0 items-center gap-2 text-[12.5px]">
                      <span className="min-w-0 flex-1 truncate text-ink" title={p.subject}>
                        {p.subject || "Untitled"}
                      </span>
                      <span className="text-faint">{timeAgo(p.at)}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {editing ? <FeedSheet {...props} feed={editing === "new" ? null : editing} onClose={() => setEditing(null)} /> : null}
    </Card>
  );
}

function FeedSheet({ pub, sb, feed, onClose }: ShellProps & { feed: Feed | null; onClose: () => void }) {
  const [v, setV] = useState<Draft>(() => (feed ? { ...feed } : blank()));
  const [cats, setCats] = useState(() => (feed?.categories ?? []).join(", "));
  const [saving, setSaving] = useState(false);
  const posts = useQuery(postsKey(pub.topic_id), async () => (must(await sb.rpc("publication_posts", { p_topic: pub.topic_id })) ?? []) as PostRow[]);
  const templates = useMemo(() => [{ value: NO_TEMPLATE, label: "No template" }, ...(posts.data ?? []).map((p) => ({ value: p.id, label: postTitle(p) }))], [posts.data]);
  const set = <K extends keyof Draft>(k: K, x: Draft[K]) => setV((o) => ({ ...o, [k]: x }));
  const flip = <T,>(list: T[], x: T, on: boolean) => (on ? [...list, x] : list.filter((y) => y !== x));

  const save = async () => {
    setSaving(true);
    try {
      const categories = cats.split(",").map((c) => c.trim()).filter(Boolean);
      must(await sb.rpc("rss_feed_save", { p_topic: pub.topic_id, p_id: feed?.id ?? null, p_values: { ...v, categories } }));
      invalidate(feedsKey(pub.topic_id));
      toast(feed ? "Feed saved" : "Feed added");
      onClose();
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      title={feed ? "Edit feed" : "Add feed"}
      onClose={onClose}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void save()} busy={saving} disabled={!v.url.trim() || !v.item_fields.length || (v.mode === "digest" && !v.days.length)}>
            Save
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4 p-5">
        <Field label="Feed address">
          <Input value={v.url} onChange={(e) => set("url", e.target.value)} placeholder="https://example.com/feed" aria-label="Feed address" autoFocus />
        </Field>
        <Field label="Send">
          <Segmented value={v.mode} options={MODES} onChange={(m) => set("mode", m)} label="Send" />
        </Field>
        {v.mode === "digest" ? (
          <>
            <Field label="Days">
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {DAY_NAMES.map((name, i) => (
                  <Checkbox key={name} on={v.days.includes(i)} onChange={(on) => set("days", flip(v.days, i, on).sort())} label={name} />
                ))}
              </div>
            </Field>
            <Field label="Time">
              <div className="flex flex-wrap items-center gap-2">
                <ClockPick label="Time" value={v.at} options={CLOCKS} onChange={(at) => set("at", at)} />
                <ZonePicker value={v.tz} onChange={(tz) => set("tz", tz)} />
              </div>
            </Field>
            <NumberField label="Most items" value={v.max_items} min={1} max={MAX_ITEMS} onChange={(x) => set("max_items", x)} />
          </>
        ) : null}
        <Field label="Template">
          <Select value={v.template_email_id ?? NO_TEMPLATE} options={templates} onChange={(id) => set("template_email_id", id || null)} ariaLabel="Template" />
        </Field>
        <Field label="Show for each item">
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {PARTS.map((p) => (
              <Checkbox key={p.value} on={v.item_fields.includes(p.value)} onChange={(on) => set("item_fields", flip(v.item_fields, p.value, on))} label={p.label} />
            ))}
          </div>
        </Field>
        <Field label="Only these categories">
          <Input value={cats} onChange={(e) => setCats(e.target.value)} placeholder="All" aria-label="Only these categories" />
        </Field>
        <label className="flex min-w-0 items-center gap-3">
          <span className="min-w-0 flex-1 text-[13px] text-ink">Send to readers tagged with the post&apos;s category</span>
          <Toggle on={v.match_tags} onChange={(x) => set("match_tags", x)} label="Send to readers tagged with the post's category" />
        </label>
        <label className="flex min-w-0 items-center gap-3">
          <span className="min-w-0 flex-1 text-[13px] text-ink">Send by itself after 30 minutes</span>
          <Toggle on={v.auto_send} onChange={(x) => set("auto_send", x)} label="Send by itself after 30 minutes" />
        </label>
      </div>
    </Sheet>
  );
}
