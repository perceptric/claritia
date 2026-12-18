"use client";

// A campaign's docs (219 campaign_docs): pages of their own beside the brief, like the messaging, the run of show or
// notes from a call. The list on the left, the open doc on the right in the same editor as the brief.

import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rankBetween } from "@/lib/rank";
import { addDoc, docsKey, loadDoc, loadDocs, removeDoc, saveDoc } from "@/lib/campaigns/client";
import type { DocJson, Teammate } from "@/lib/campaigns/shape";
import { FileText, Plus, Trash } from "../../Icons";
import { AiTag } from "../Ai";
import { askConfirm } from "../Dialogs";
import { DocEditor } from "../editor/DocEditor";
import type { EditorCards } from "../editor/types";
import { Button, ErrorNote, errorText, IconButton, invalidate, Loading, timeAgo, useQuery } from "../ui";
import { Comments } from "./Thread";
import { peopleOf } from "./tasks";

export function Docs({ sb, ws, plan, docId, me, team, cards, open, onOpenCard, onMakeTask }: { sb: SupabaseClient; ws: string; plan: string; docId: string; me: string; team: Teammate[]; cards: EditorCards; open: (id: string) => void; onOpenCard: (kind: "piece" | "task", id: string) => void; onMakeTask: (text: string) => Promise<string | null> }) {
  const list = useQuery(docsKey(plan), () => loadDocs(sb, plan));
  const [error, setError] = useState("");
  const current = docId || list.data?.[0]?.id || "";
  const add = async () => {
    setError("");
    try {
      const made = await addDoc(sb, ws, plan, "Untitled", rankBetween(list.data?.at(-1)?.position ?? null, null), me);
      invalidate(docsKey(plan));
      open(made.id);
    } catch (e) {
      setError(errorText(e));
    }
  };
  if (list.error) return <ErrorNote message={errorText(list.error)} onRetry={list.reload} />;
  if (!list.data) return <Loading />;
  if (!list.data.length)
    return (
      <div className="flex min-w-0 flex-col items-start gap-2 py-2">
        <p className="text-[13px] text-muted">No docs yet.</p>
        <Button size="sm" icon={<Plus size={14} />} onClick={() => void add()}>
          New doc
        </Button>
        <ErrorNote message={error} onClose={() => setError("")} />
      </div>
    );
  return (
    <div className="flex min-w-0 flex-col gap-4 md:flex-row">
      <nav aria-label="Docs" className="flex shrink-0 flex-col gap-0.5 md:w-56">
        {list.data.map((d) => (
          <button
            key={d.id}
            type="button"
            onClick={() => open(d.id)}
            aria-current={d.id === current ? "page" : undefined}
            className={`flex min-w-0 items-start gap-2 rounded-md px-2 py-1.5 text-left text-[13px] ${d.id === current ? "bg-card font-medium text-ink shadow-chip" : "text-body hover:bg-hover"}`}
          >
            <FileText size={14} className="mt-0.5 shrink-0 text-muted" />
            <span className="min-w-0 flex-1 break-words">{d.title}</span>
            {d.made_by === "tia" ? <AiTag /> : null}
          </button>
        ))}
        <button type="button" onClick={() => void add()} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] text-muted hover:bg-hover hover:text-ink">
          <Plus size={14} />
          New doc
        </button>
      </nav>
      <div className="min-w-0 flex-1">
        <ErrorNote message={error} onClose={() => setError("")} />
        {current ? <OneDoc key={current} sb={sb} ws={ws} plan={plan} id={current} me={me} team={team} cards={cards} onOpenCard={onOpenCard} onMakeTask={onMakeTask} onGone={() => open("")} /> : null}
      </div>
    </div>
  );
}

function OneDoc({ sb, ws, plan, id, me, team, cards, onOpenCard, onMakeTask, onGone }: { sb: SupabaseClient; ws: string; plan: string; id: string; me: string; team: Teammate[]; cards: EditorCards; onOpenCard: (kind: "piece" | "task", id: string) => void; onMakeTask: (text: string) => Promise<string | null>; onGone: () => void }) {
  const q = useQuery(`campaign_doc:${id}`, () => loadDoc(sb, id));
  const [title, setTitle] = useState<string | null>(null);
  const [error, setError] = useState("");
  const save = async (patch: { title?: string; doc?: DocJson; body?: string }) => {
    setError("");
    try {
      await saveDoc(sb, id, patch);
      if (patch.title) invalidate(docsKey(plan));
    } catch (e) {
      setError(errorText(e));
    }
  };
  const remove = async () => {
    if (!(await askConfirm(`Delete ${q.data?.title ?? "this doc"}?`, { ok: "Delete", danger: true }))) return;
    await removeDoc(sb, id);
    invalidate(docsKey(plan));
    onGone();
  };
  if (q.error) return <ErrorNote message={errorText(q.error)} onRetry={q.reload} />;
  if (!q.data) return <Loading />;
  const shown = title ?? q.data.title;
  return (
    <article className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 items-start gap-2">
        <input
          aria-label="Title"
          value={shown}
          maxLength={200}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => shown.trim() && shown.trim() !== q.data!.title && void save({ title: shown.trim() })}
          className="min-w-0 flex-1 bg-transparent text-[24px] leading-tight font-semibold tracking-[-0.02em] text-ink outline-none"
        />
        <IconButton label="Delete doc" onClick={() => void remove()}>
          <Trash size={14} />
        </IconButton>
      </div>
      <p className="text-[12px] text-faint">{`Changed ${timeAgo(q.data.updated_at)}`}</p>
      <ErrorNote message={error} onClose={() => setError("")} />
      <DocEditor docKey={id} value={q.data.doc} onSave={(doc, body) => save({ doc, body })} people={peopleOf(team)} cards={cards} onOpenCard={onOpenCard} onMakeTask={onMakeTask} placeholder="Type / for blocks, @ to mention" />
      <section aria-label="Comments" className="mt-6 flex min-w-0 flex-col gap-3 border-t border-line pt-4">
        <h3 className="text-[13px] font-semibold text-ink">Comments</h3>
        <Comments sb={sb} ws={ws} plan={plan} target="doc" targetId={id} me={me} team={team} />
      </section>
    </article>
  );
}
