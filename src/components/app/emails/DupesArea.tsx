"use client";

// Possible duplicates in Audiences (docs/salesforce-hygiene-plan.md H4, 223): the nightly finder's pairs side by side,
// with Merge (the left one stays, the right one's blanks fill it) and Not the same. Pairs come from
// contact_dupes_list; Merge is contacts_merge, Not the same is contact_dupes_dismiss.

import { useState } from "react";
import { askConfirm } from "../Dialogs";
import { Button, ErrorNote, errorText, Loading, must, timeAgo, useQuery, type ViewProps } from "../ui";

type Sb = ViewProps["sb"];
type Card = { id: string; email: string; name: string | null; phone: string | null; title: string | null; company: string | null; created_at: string };
type Pair = { a: Card; b: Card; why: "phone" | "name_company"; found_at: string };

const WHY: Record<Pair["why"], string> = { phone: "Same phone", name_company: "Same name and company" };
export const dupesKey = (ws: string) => `contact_dupes:${ws}`;

function Person({ c }: { c: Card }) {
  const lines = [c.title, c.company, c.phone].filter(Boolean);
  return (
    <div className="flex min-w-0 flex-1 basis-56 flex-col gap-0.5 rounded-md bg-card p-3 shadow-chip">
      <span className="text-[13px] font-medium text-ink wrap-break-word">{c.name ?? c.email}</span>
      {c.name ? <span className="text-[12px] text-muted wrap-break-word">{c.email}</span> : null}
      {lines.map((l) => (
        <span key={l} className="text-[12px] text-muted wrap-break-word">
          {l}
        </span>
      ))}
      <span className="text-[12px] text-faint">Added {timeAgo(c.created_at)}</span>
    </div>
  );
}

export function DupesArea({ sb, ws, onChanged }: { sb: Sb; ws: string; onChanged: () => void }) {
  const q = useQuery(dupesKey(ws), async () => must(await sb.rpc("contact_dupes_list", { p_ws: ws })) as Pair[]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const act = async (p: Pair, run: () => Promise<unknown>) => {
    setError("");
    setBusy(`${p.a.id}:${p.b.id}`);
    try {
      await run();
      q.reload();
      onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };
  const merge = async (p: Pair) => {
    const keep = p.a.name ?? p.a.email;
    const drop = p.b.name ?? p.b.email;
    if (!(await askConfirm(`Merge ${drop} into ${keep}`, { body: "Emails, submissions, meetings and lists are merged. This action can't be undone.", ok: "Merge" }))) return;
    await act(p, async () => must(await sb.rpc("contacts_merge", { p_keep: p.a.id, p_drop: p.b.id })));
  };
  const dismiss = (p: Pair) => act(p, async () => must(await sb.rpc("contact_dupes_dismiss", { p_a: p.a.id, p_b: p.b.id })));

  if (!q.data) return q.error ? <ErrorNote message={q.error} onRetry={q.reload} className="mx-4 mt-3" /> : <Loading />;
  if (!q.data.length) return <p className="p-4 text-[13px] text-muted">No possible duplicates</p>;
  return (
    <div className="flex min-w-0 flex-col gap-3 p-4">
      <ErrorNote message={error} onClose={() => setError("")} />
      {q.data.map((p) => {
        const key = `${p.a.id}:${p.b.id}`;
        return (
          <section key={key} aria-label={WHY[p.why]} className="flex min-w-0 flex-col gap-2 rounded-lg bg-paper p-3 shadow-rest">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <span className="text-[12px] text-muted">{WHY[p.why]}</span>
              <div className="flex min-w-0 flex-wrap gap-2">
                <Button variant="ghost" size="sm" disabled={busy === key} onClick={() => void dismiss(p)}>
                  Not a duplicate
                </Button>
                <Button size="sm" disabled={busy === key} onClick={() => void merge(p)}>
                  Merge
                </Button>
              </div>
            </div>
            <div className="flex min-w-0 flex-wrap gap-2">
              <Person c={p.a} />
              <Person c={p.b} />
            </div>
          </section>
        );
      })}
    </div>
  );
}
