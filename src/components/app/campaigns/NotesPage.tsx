"use client";

// What Tia remembers about the team (docs/tia-campaigns-plan.md Part 2, tia_notes): goals, audience facts and
// lessons from results, which go into every chat. People can add, change and delete them here.

import { useState } from "react";
import { NOTE_KINDS, type Note, type NoteKind } from "@/lib/campaigns/shape";
import { Trash } from "../../Icons";
import { AiTag } from "../Ai";
import { Select } from "../Select";
import { Button, ErrorNote, errorText, IconButton, Input, Loading, must, Page, useQuery, type ViewProps } from "../ui";

const KIND_LABEL: Record<NoteKind, string> = { goal: "Goal", audience: "Audience", lesson: "Lesson", fact: "Fact" };
const NOTE_MAX = 500;

export function NotesPage({ sb, ws, navigate }: ViewProps) {
  const q = useQuery(`tia_notes:${ws.id}`, async () => must(await sb.from("tia_notes").select("id, kind, text, made_by, created_at").eq("workspace_id", ws.id).order("created_at")) as Note[]);
  const [kind, setKind] = useState<NoteKind>("fact");
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const run = async (f: () => PromiseLike<{ error: { message: string } | null }>) => {
    setError("");
    const r = await f();
    if (r.error) setError(r.error.message);
    q.reload();
  };
  const list = () => {
    if (!q.data) return <Loading />;
    if (!q.data.length) return <p className="text-[13px] text-muted">No notes yet. Tia adds them as she learns, or add one above.</p>;
    return (
      <ul className="flex min-w-0 flex-col rounded-xl bg-card shadow-rest">
        {q.data.map((n) => (
          <li key={n.id} className="flex min-w-0 items-start gap-3 border-b border-line px-4 py-3 last:border-b-0">
            <span className="w-20 shrink-0 pt-0.5 text-[12px] text-muted">{KIND_LABEL[n.kind]}</span>
            <span className="min-w-0 flex-1 text-[13.5px] break-words text-ink">{n.text}</span>
            {n.made_by === "tia" ? <AiTag /> : null}
            <IconButton label="Delete note" onClick={() => void run(() => sb.from("tia_notes").delete().eq("id", n.id))}>
              <Trash size={14} />
            </IconButton>
          </li>
        ))}
      </ul>
    );
  };
  return (
    <Page title="Tia's notes" count={q.data?.length || undefined} trail={[{ label: "Campaigns", onClick: () => navigate("campaigns") }]}>
      <div className="mx-auto flex max-w-[720px] min-w-0 flex-col gap-4">
        <ErrorNote message={error || (q.error ? errorText(q.error) : "")} onClose={() => setError("")} />
        <form
          className="flex min-w-0 flex-wrap items-center gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!text.trim()) return;
            await run(() => sb.from("tia_notes").insert({ workspace_id: ws.id, kind, text: text.trim(), made_by: "person" }));
            setText("");
          }}
        >
          <Select<NoteKind> ariaLabel="Kind" value={kind} onChange={setKind} options={NOTE_KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))} down />
          <Input aria-label="New note" value={text} maxLength={NOTE_MAX} onChange={(e) => setText(e.target.value)} placeholder="Something Tia should always know" className="h-8 min-w-0 flex-1" />
          <Button type="submit" size="sm" disabled={!text.trim()}>
            Add
          </Button>
        </form>
        {list()}
      </div>
    </Page>
  );
}
