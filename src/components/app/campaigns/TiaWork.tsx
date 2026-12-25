"use client";

// What Tia handed back on a campaign, as one card over its pieces (docs/tia-works-plan.md): each email drawn small as
// it will arrive, what she asks a person to check, and Approve. Her note's own list isn't repeated: the rows are it.

import { useMemo } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { pieceKind, pieceName } from "@/lib/campaigns/pieces";
import type { Item } from "@/lib/campaigns/shape";
import { countOf, type Draft, type Handed } from "@/lib/campaigns/tiaWork";
import { Check, FileText, Flag } from "../../Icons";
import { AiAvatar } from "../Ai";
import { buildDoc, docOf, filled, type CanvasKit } from "../emails/canvas/preview";
import { kitsBrandFirst } from "@/lib/brand/workspaceKit";
import { Button, must, useQuery } from "../ui";
import { PieceMark } from "./pieceParts";

const EMAIL_WIDTH = 600;
const [THUMB_W, THUMB_H] = [112, 84];
const FACE = 24;

type EmailRow = { id: string; subject: string; doc: unknown };

/** The top of an email, drawn for real. It only shows: the click goes to the row's button. */
function Thumb({ html }: { html: string }) {
  const scale = THUMB_W / EMAIL_WIDTH;
  return (
    <span aria-hidden="true" className="keep-light relative block overflow-hidden rounded-md bg-white shadow-chip" style={{ width: THUMB_W, height: THUMB_H }}>
      {html ? <iframe title="" tabIndex={-1} sandbox="" srcDoc={html} className="pointer-events-none absolute top-0 left-0 border-0" style={{ width: EMAIL_WIDTH, height: THUMB_H / scale, transform: `scale(${scale})`, transformOrigin: "0 0" }} /> : null}
    </span>
  );
}

export type TiaWorkActs = { me: string; who: (id: string) => string; open: (d: Draft) => void; openTask: (id: string) => void; change: (i: Item) => void; sendBack: (id: string) => void; approve: (list: Item[]) => void; done: (id: string) => void };

export function TiaWork({ sb, ws, handed, ...act }: { sb: SupabaseClient; ws: string; handed: Handed[] } & TiaWorkActs) {
  const drafts = handed.flatMap((h) => h.drafts);
  const ids = [...new Set(drafts.flatMap((d) => (d.emailId ? [d.emailId] : [])))].sort();
  const q = useQuery(ids.length ? `tia_drafts:${ids.join()}` : null, async () => {
    const [mails, kits] = await Promise.all([sb.from("emails").select("id, subject, doc").eq("workspace_id", ws).in("id", ids), kitsBrandFirst<CanvasKit>(sb, ws, "id, tokens, logo_url, design")]);
    return { mails: must(mails) as EmailRow[], kits: must(kits) ?? [] };
  });
  const mails = useMemo(() => new Map((q.data?.mails ?? []).map((m) => [m.id, { subject: m.subject, html: filled(buildDoc(docOf(m), q.data!.kits)) }])), [q.data]);
  const mine = (i: Item) => !i.approver || i.approver === act.me;
  const ready = drafts.flatMap((d) => (d.item && mine(d.item) ? [d.item] : []));
  return (
    <section aria-label="Work by Tia" className="flex min-w-0 flex-col overflow-hidden rounded-xl bg-card shadow-rest">
      <header className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line-light px-4 py-3">
        <AiAvatar size={FACE} />
        <h3 className="min-w-[140px] flex-1 text-[14px] font-semibold text-ink">{drafts.length ? `Tia wrote ${countOf(drafts)}` : "Tia finished"}</h3>
        {ready.length > 1 ? (
          <Button size="sm" variant="primary" onClick={() => act.approve(ready)}>
            {`Approve all ${ready.length}`}
          </Button>
        ) : null}
      </header>
      <ul className="flex min-w-0 flex-col">
        {handed.map((h) => (
          <li key={h.task.id} className="flex min-w-0 flex-col gap-3 border-b border-line-light px-4 py-3.5 last:border-b-0">
            {h.drafts.map((d) => {
              const mail = d.emailId ? mails.get(d.emailId) : undefined;
              const name = d.item ? pieceName(d.item) : d.name;
              return (
                <div key={d.key} data-draft={d.key} className="flex min-w-0 flex-wrap items-start gap-x-3.5 gap-y-2.5">
                  <button type="button" aria-label={`Open ${name}`} onClick={() => act.open(d)} className="shrink-0 rounded-md focus-visible:shadow-focus">
                    {d.emailId ? (
                      <Thumb html={mail?.html ?? ""} />
                    ) : (
                      <span className="grid place-content-center rounded-md bg-paper text-muted shadow-chip" style={{ width: THUMB_W, height: THUMB_H }}>
                        {d.item ? <PieceMark piece={d.item} size={22} /> : <FileText size={20} />}
                      </span>
                    )}
                  </button>
                  <div className="flex min-w-[200px] flex-1 flex-col gap-1">
                    <button type="button" onClick={() => act.open(d)} className="w-fit rounded-sm text-left text-[14px] font-medium break-words text-ink hover:underline focus-visible:shadow-focus">
                      {name}
                    </button>
                    <p className="text-[13px] break-words text-muted">{mail?.subject && mail.subject !== name ? mail.subject : d.item ? pieceKind(d.item) : d.kind}</p>
                    {h.drafts.length === 1 ? <Checks list={h.checks} /> : null}
                  </div>
                  <span className="ml-auto flex shrink-0 flex-wrap items-center gap-1.5">
                    {d.item && !mine(d.item) ? (
                      <span className="text-[13px] text-muted">{`With ${act.who(d.item.approver!)} for approval`}</span>
                    ) : d.item ? (
                      <>
                        <Button variant="plain" size="sm" onClick={() => (d.item!.approver ? act.sendBack(d.item!.id) : act.change(d.item!))}>
                          {d.item.approver ? "Request changes" : "Change"}
                        </Button>
                        <Button variant="ghost" size="sm" icon={<Check size={13} />} onClick={() => act.approve([d.item!])}>
                          Approve
                        </Button>
                      </>
                    ) : null}
                  </span>
                </div>
              );
            })}
            {h.drafts.length > 1 ? <Checks list={h.checks} /> : null}
            {/* Nothing here to approve, or something that isn't on the plan: the task itself is what gets finished. */}
            {h.drafts.some((d) => d.item) ? null : (
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
                <span className="min-w-[180px] flex-1 text-[14px] break-words text-ink">
                  <button type="button" onClick={() => act.openTask(h.task.id)} className="rounded-sm text-left font-medium hover:underline focus-visible:shadow-focus">
                    {h.task.text}
                  </button>
                  {h.summary ? <span className="block text-[13px] text-muted">{h.summary}</span> : null}
                  {h.drafts.length ? null : <Checks list={h.checks} />}
                </span>
                <Button size="sm" variant="ghost" icon={<Check size={13} />} onClick={() => act.done(h.task.id)}>
                  Done
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What she asks a person to look at before it goes out. */
export function Checks({ list }: { list: string[] }) {
  if (!list.length) return null;
  return (
    <ul aria-label="To check" className="mt-1 flex min-w-0 flex-col gap-1">
      <li role="presentation" className="text-[12px] font-semibold text-muted">To check</li>
      {list.map((c) => (
        <li key={c} className="flex min-w-0 items-start gap-1.5 text-[13px] leading-[18px] text-body">
          <Flag size={13} className="mt-[3px] shrink-0 text-amber" />
          <span className="min-w-0 break-words">{c}</span>
        </li>
      ))}
    </ul>
  );
}

