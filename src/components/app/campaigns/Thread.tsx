"use client";

// Comments on a campaign, a task, a piece or a doc (219 campaign_comments), and the activity that goes with them.
// Typing @ picks a teammate or Tia; the people picked get an alert, and a mention of Tia asks her to act on it.

import { useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { activityKey, addComment, commentsKey, loadActivity, loadComments, removeComment, resolveComment } from "@/lib/campaigns/client";
import { TASK_STATUS_LABEL, type Activity, type Comment, type CommentTarget, type TaskStatus, type Teammate } from "@/lib/campaigns/shape";
import { AiAvatar } from "../Ai";
import { Check, Trash } from "../../Icons";
import { PersonAvatar } from "../people";
import { Button, ErrorNote, errorText, invalidate, timeAgo, useQuery } from "../ui";

const TIA = "tia";
const MAX_LEN = 4000;
const PICKS = 6;
const TEXT_ROWS = 2;
const FACE = 22;

type Who = { id: string; label: string; photo?: string | null };
/** "ana@juniper.io" → "ana". */
export const shortName = (email: string) => email.split("@")[0] || email;

function Face({ id, team, size = FACE }: { id: string | null; team: Teammate[]; size?: number }) {
  if (!id) return <AiAvatar size={size} />;
  const m = team.find((x) => x.user_id === id);
  return <PersonAvatar photo={m?.photo} label={m && shortName(m.email)} size={size} />;
}

/** One comment box with @ for people. */
function Composer({ team, onSend, busy }: { team: Teammate[]; onSend: (text: string, mentions: string[], tia: boolean) => void; busy: boolean }) {
  const [text, setText] = useState("");
  const [query, setQuery] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const people: Who[] = useMemo(() => [{ id: TIA, label: "Tia" }, ...team.map((m) => ({ id: m.user_id, label: shortName(m.email), photo: m.photo }))], [team]);
  const picks = query === null ? [] : people.filter((p) => p.label.toLowerCase().startsWith(query.toLowerCase())).slice(0, PICKS);
  const onType = (v: string) => {
    setText(v);
    const upTo = v.slice(0, box.current?.selectionStart ?? v.length);
    const at = upTo.lastIndexOf("@");
    const word = at >= 0 ? upTo.slice(at + 1) : "";
    setQuery(at >= 0 && !word.includes(" ") && (at === 0 || upTo[at - 1] === " " || upTo[at - 1] === "\n") ? word : null);
  };
  const pick = (p: Who) => {
    const end = box.current?.selectionStart ?? text.length;
    const at = text.slice(0, end).lastIndexOf("@");
    setText(`${text.slice(0, at)}@${p.label} ${text.slice(end)}`);
    setQuery(null);
    box.current?.focus();
  };
  const send = () => {
    const t = text.trim();
    if (!t) return;
    const named = people.filter((p) => t.includes(`@${p.label}`));
    onSend(t, named.filter((p) => p.id !== TIA).map((p) => p.id), named.some((p) => p.id === TIA));
    setText("");
  };
  return (
    <div className="relative flex min-w-0 flex-col gap-2">
      <textarea
        ref={box}
        aria-label="Comment"
        value={text}
        maxLength={MAX_LEN}
        rows={TEXT_ROWS}
        placeholder="Comment, @ to mention"
        onChange={(e) => onType(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send();
          if (e.key === "Escape") setQuery(null);
        }}
        className="min-h-[60px] w-full resize-y rounded-md bg-card px-3 py-2 text-[13px] text-ink shadow-input outline-none placeholder:text-faint"
      />
      {picks.length ? (
        <ul role="listbox" aria-label="Team members" className="absolute top-full left-0 z-20 mt-1 w-56 overflow-hidden rounded-lg bg-card py-1 shadow-rest">
          {picks.map((p) => (
            <li key={p.id}>
              <button type="button" onMouseDown={(e) => { e.preventDefault(); pick(p); }} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] hover:bg-hover">
                {p.id === TIA ? <AiAvatar size={18} /> : <PersonAvatar photo={p.photo} label={p.label} size={18} />}
                <span className="min-w-0 break-words">{p.label}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="primary" disabled={busy || !text.trim()} onClick={send}>
          Comment
        </Button>
      </div>
    </div>
  );
}

/** Comments on one thing, oldest first, with a box to add one. */
export function Comments({ sb, ws, plan, target, targetId, me, team, onTia }: { sb: SupabaseClient; ws: string; plan: string; target: CommentTarget; targetId: string; me: string; team: Teammate[]; onTia?: (text: string) => void }) {
  const key = commentsKey(`${target}:${targetId}`);
  const q = useQuery(key, () => loadComments(sb, target, targetId));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const emails = Object.fromEntries(team.map((m) => [m.user_id, m.email]));
  const act = async (f: () => Promise<unknown>) => {
    setError("");
    try {
      await f();
    } catch (e) {
      setError(errorText(e));
    }
    invalidate(key);
    invalidate(activityKey(plan));
  };
  const send = async (text: string, mentions: string[], tia: boolean) => {
    setBusy(true);
    await act(() => addComment(sb, ws, plan, { target, target_id: targetId, text, mentions, mentions_tia: tia }));
    setBusy(false);
    if (tia) onTia?.(text);
  };
  const list: Comment[] = q.data ?? [];
  return (
    <section aria-label="Comments" className="flex min-w-0 flex-col gap-3">
      <ErrorNote message={error} onClose={() => setError("")} />
      {list.length ? (
        <ul className="flex min-w-0 flex-col gap-3">
          {list.map((c) => (
            <li key={c.id} className={`flex min-w-0 gap-2.5 ${c.resolved_at ? "opacity-60" : ""}`}>
              <Face id={c.author} team={team} />
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-[12px]">
                  <span className="font-medium text-ink">{c.author ? shortName(emails[c.author] ?? "A team member") : "Tia"}</span>
                  <span className="text-faint">{timeAgo(c.created_at)}</span>
                  <span className="flex-1" />
                  <button type="button" aria-label={c.resolved_at ? "Reopen" : "Resolve"} title={c.resolved_at ? "Reopen" : "Resolve"} onClick={() => void act(() => resolveComment(sb, c.id, !c.resolved_at))} className="press rounded-sm p-1 text-muted hover:bg-hover hover:text-ink">
                    <Check size={13} />
                  </button>
                  {c.author === me ? (
                    <button type="button" aria-label="Delete" title="Delete" onClick={() => void act(() => removeComment(sb, c.id))} className="press rounded-sm p-1 text-muted hover:bg-hover hover:text-danger">
                      <Trash size={13} />
                    </button>
                  ) : null}
                </div>
                <p className="text-[13px] break-words whitespace-pre-wrap text-body">{c.text}</p>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      <Composer team={team} busy={busy} onSend={(t, m, tia) => void send(t, m, tia)} />
    </section>
  );
}

const WHAT: Record<string, string> = {
  created: "created the campaign",
  renamed: "renamed",
  status: "moved",
  assigned: "assigned",
  dates: "changed the dates of",
  done: "finished",
  reopened: "reopened",
  deleted: "deleted",
  approved: "approved",
  sent_back: "requested changes to",
  commented: "commented on",
  doc_added: "added the doc",
  added_task: "added the task",
  added_piece: "added the piece",
};
const statusWords = (v: unknown) => (typeof v === "string" && v in TASK_STATUS_LABEL ? TASK_STATUS_LABEL[v as TaskStatus] : String(v ?? ""));

/** One line of activity: who, what, which, and where it went. */
export function activityLine(a: Activity, emails: Record<string, string>): string {
  const who = a.actor ? shortName(emails[a.actor] ?? "A team member") : "Tia";
  const d = a.detail;
  const title = String(d.title ?? d.to ?? "");
  const to = a.what === "status" && d.to ? ` to ${statusWords(d.to)}` : "";
  const person = (v: unknown) => {
    if (v === "tia") return "Tia";
    return v ? shortName(emails[String(v)] ?? "someone") : "nobody";
  };
  if (a.what === "assigned") return `${who} assigned "${title}" to ${person(d.to)}`;
  if (a.what === "renamed") return `${who} renamed "${String(d.from ?? "")}" to "${String(d.to ?? "")}"`;
  const name = title && a.what !== "created" ? ` "${title}"` : "";
  return `${who} ${WHAT[a.what] ?? a.what}${name}${to}`;
}

/** A campaign's or a task's changes, newest first. */
export function ActivityFeed({ sb, ws, plan, task, team }: { sb: SupabaseClient; ws: string; plan: string; task?: string; team: Teammate[] }) {
  const q = useQuery(activityKey(plan, task ?? ""), () => loadActivity(sb, ws, plan, task));
  const emails = Object.fromEntries(team.map((m) => [m.user_id, m.email]));
  if (q.error) return <ErrorNote message={q.error} onRetry={q.reload} />;
  const list = q.data ?? [];
  if (!list.length) return <p className="text-[13px] text-muted">No changes yet.</p>;
  return (
    <ul className="flex min-w-0 flex-col">
      {list.map((a) => (
        <li key={a.id} className="flex min-w-0 items-start gap-2.5 py-1.5">
          <Face id={a.actor} team={team} size={18} />
          <span className="min-w-0 flex-1 text-[13px] break-words text-body">{activityLine(a, emails)}</span>
          <span className="shrink-0 text-[12px] text-faint">{timeAgo(a.at)}</span>
        </li>
      ))}
    </ul>
  );
}
