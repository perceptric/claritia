"use client";

// More in a post's report (docs/transactional-newsletter-v4-plan.md K19): each link's clicks, unique clicks,
// click-to-delivered and click-to-open, with who clicked and Edit link (Pro); who opened, who didn't, bounces and
// complaints, each opening its people; and the post page's numbers.

import { useState } from "react";
import { Lock, Pencil, Users } from "../../Icons";
import { askText } from "../Dialogs";
import { toast } from "../Toaster";
import { errorText, invalidate, must, useQuery, type ViewProps } from "../ui";
import { Card, n, pct } from "./newsletterParts";
import { PeoplePanel, type People } from "./PeoplePanel";

type Link = { i: number; url: string; people: number; clicks: number };
type Counts = { sent: number; delivered: number; opened: number; clicked: number; bounced: number; complained: number; unsubscribed: number };
type More = {
  link_edit: boolean;
  link_edit_lock: string;
  edits: { link: number; old_url: string; new_url: string; at: string; by: string | null }[];
  web: { views: number; signed_in: number; likes: number; comments: number; joined: number };
};
type Group = "opened" | "not_opened" | "clicked" | "bounced" | "complained" | "unsubscribed";
type Open = { kind: Group; link: number | null; title: string };

const GROUPS: { kind: Group; label: string; count: (c: Counts) => number }[] = [
  { kind: "opened", label: "Opened", count: (c) => c.opened },
  { kind: "not_opened", label: "Didn't open", count: (c) => Math.max(0, c.sent - c.opened - c.bounced) },
  { kind: "clicked", label: "Clicked", count: (c) => c.clicked },
  { kind: "bounced", label: "Bounced", count: (c) => c.bounced },
  { kind: "complained", label: "Marked as spam", count: (c) => c.complained },
  { kind: "unsubscribed", label: "Unsubscribed", count: (c) => c.unsubscribed },
];
// A link's scheme, left off where it shows: "https://a.b" matches "https://"; "a.b" doesn't.
// https://regex101.com/?regex=%5Ehttps%3F%3A%5C%2F%5C%2F&testString=https%3A%2F%2Fa.b%0Aa.b
const SCHEME = /^https?:\/\//;
const bare = (u: string) => u.replace(SCHEME, "");
const moreKey = (id: string) => `newsletter_issue_more:${id}`;

function People({ sb, ws, id, open, onClose }: Pick<ViewProps, "sb" | "ws"> & { id: string; open: Open; onClose: () => void }) {
  return (
    <PeoplePanel
      sb={sb}
      ws={ws}
      title={open.title}
      queryKey={`newsletter_issue_people:${id}:${open.kind}:${open.link ?? ""}`}
      load={async (q, limit) => must(await sb.rpc("newsletter_issue_people", { p_email: id, p_kind: open.kind, p_link: open.link, p_q: q || null, p_limit: limit, p_offset: 0 })) as People}
      act={async (action, value) => must(await sb.rpc("newsletter_issue_people_act", { p_email: id, p_kind: open.kind, p_link: open.link, p_action: action, p_value: value })) as number}
      onClose={onClose}
    />
  );
}

/** The Links card: each link's numbers, who clicked, and Edit link on Pro. */
export function ReportLinks({ sb, ws, id, links, counts, onChanged }: Pick<ViewProps, "sb" | "ws"> & { id: string; links: Link[]; counts: Counts; onChanged: () => void }) {
  const more = useQuery(moreKey(id), async () => must(await sb.rpc("newsletter_issue_more", { p_email: id })) as More);
  const [open, setOpen] = useState<Open | null>(null);
  const m = more.data;
  const edit = async (l: Link) => {
    if (!m?.link_edit) return toast({ text: m?.link_edit_lock ?? "", tone: "error" });
    const url = (await askText("Edit link", { initial: l.url, ok: "Save" }))?.trim();
    if (!url || url === l.url) return;
    try {
      must(await sb.rpc("newsletter_link_edit", { p_email: id, p_link: l.i, p_url: url }));
      invalidate(moreKey(id));
      onChanged();
      toast({ text: "Link changed" });
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    }
  };
  return (
    <Card title="Links">
      {links.length ? (
        <ul className="flex flex-col">
          {links.map((l) => (
            <li key={l.i} className="flex min-w-0 flex-col gap-1 border-t border-line py-2.5 first:border-t-0">
              <span className="flex min-w-0 items-center gap-2">
                <button type="button" onClick={() => setOpen({ kind: "clicked", link: l.i, title: bare(l.url) })} title={l.url} className="min-w-0 flex-1 truncate rounded-sm text-left text-[13px] text-ink hover:underline focus-visible:shadow-focus">
                  {bare(l.url)}
                </button>
                <button type="button" aria-label={m?.link_edit ? "Edit link" : (m?.link_edit_lock ?? "Edit link")} title={m?.link_edit ? "Edit link" : m?.link_edit_lock} onClick={() => void edit(l)} className="press grid size-7 shrink-0 place-items-center rounded-full text-muted hover:bg-hover hover:text-ink focus-visible:shadow-focus">
                  {m && !m.link_edit ? <Lock size={13} /> : <Pencil size={13} />}
                </button>
              </span>
              <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-muted tabular-nums">
                <span>{n(l.people)} unique</span>
                <span>{n(l.clicks)} clicks</span>
                <span title="Of people it reached">{pct(l.people, counts.delivered)} CTR</span>
                <span title="Of people who opened">{pct(l.people, counts.opened)} CTO</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-muted">No links in this issue</p>
      )}
      {m?.edits.length ? (
        <ul className="flex flex-col gap-1 border-t border-line pt-2.5">
          {m.edits.map((e) => (
            <li key={`${e.link}-${e.at}`} className="min-w-0 text-[12px] break-words text-muted">
              <Pencil size={11} /> {bare(e.old_url)} → {bare(e.new_url)}
              {e.by ? ` · ${e.by}` : ""}
            </li>
          ))}
        </ul>
      ) : null}
      {open ? <People sb={sb} ws={ws} id={id} open={open} onClose={() => setOpen(null)} /> : null}
    </Card>
  );
}

/** Who did what (each opens its people), and the post page's numbers. */
export function ReportPeople({ sb, ws, id, counts }: Pick<ViewProps, "sb" | "ws"> & { id: string; counts: Counts }) {
  const more = useQuery(moreKey(id), async () => must(await sb.rpc("newsletter_issue_more", { p_email: id })) as More);
  const [open, setOpen] = useState<Open | null>(null);
  const w = more.data?.web;
  const web = w
    ? [
        { label: "Views", v: w.views },
        { label: "Signed-in readers", v: w.signed_in },
        { label: "Likes", v: w.likes },
        { label: "Comments", v: w.comments },
        { label: "New subscribers", v: w.joined },
      ]
    : [];
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[3fr_2fr]">
      <Card title="People">
        <ul className="flex flex-wrap gap-2">
          {GROUPS.map((g) => (
            <li key={g.kind}>
              <button type="button" onClick={() => setOpen({ kind: g.kind, link: null, title: g.label })} className="press inline-flex items-center gap-1.5 rounded-sm bg-card px-3 py-1.5 text-[12.5px] text-ink shadow-chip hover:bg-paper focus-visible:shadow-focus">
                <Users size={12} />
                {g.label}
                <span className="text-muted tabular-nums">{n(g.count(counts))}</span>
              </button>
            </li>
          ))}
        </ul>
      </Card>
      <Card title="On the web">
        <ul className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
          {web.map((x) => (
            <li key={x.label} className="flex min-w-0 flex-col">
              <span className="text-[12px] text-muted">{x.label}</span>
              <span className="text-[16px] font-semibold text-ink tabular-nums">{n(x.v)}</span>
            </li>
          ))}
        </ul>
      </Card>
      {open ? <People sb={sb} ws={ws} id={id} open={open} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}
