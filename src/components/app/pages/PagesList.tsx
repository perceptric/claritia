"use client";

// Landing pages, the list (docs/conversion-layout-plan.md Part 5): each page with Draft or Live, its visits and its
// sign-ups. New page asks what the page is for and Tia writes the first version. Before there are pages, the first
// screen says what they're for once.

import { useState } from "react";
import { Plus } from "../../Icons";
import { AiMark } from "../Ai";
import { askText } from "../Dialogs";
import { toast } from "../Toaster";
import { ToolIntro } from "../ToolIntro";
import { Badge, Button, ErrorNote, errorText, invalidate, Loading, Page, useQuery, type ViewProps } from "../ui";
import { fetchPages, listKey, writePage, type PageRow } from "./data";

const n = (v: number) => v.toLocaleString("en-US");

function useNewPage({ session, ws, navigate }: ViewProps) {
  const [busy, setBusy] = useState(false);
  const create = async () => {
    const about = (await askText("What's this page for?", { placeholder: "A free first class at our yoga studio", ok: "Write it" }))?.trim();
    if (!about) return;
    setBusy(true);
    try {
      const page = await writePage(session, ws.id, about);
      invalidate("landing_pages");
      navigate("pages", page.id);
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    } finally {
      setBusy(false);
    }
  };
  const button = (
    <Button onClick={() => void create()} busy={busy}>
      {busy ? (
        <>
          <AiMark size={14} working /> Tia is writing
        </>
      ) : (
        <>
          <Plus size={14} /> New page
        </>
      )}
    </Button>
  );
  return button;
}

function Row({ p, open }: { p: PageRow; open: () => void }) {
  const live = p.status === "live";
  return (
    <li>
      <button
        type="button"
        onClick={open}
        className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-5 py-3 text-left transition-colors duration-quick hover:bg-hover focus-visible:shadow-focus focus-visible:outline-none sm:grid-cols-[minmax(0,1fr)_90px_90px_90px]"
      >
        <span className="flex min-w-0 flex-col">
          <span className="break-words text-[14px] font-medium text-ink">{p.name}</span>
          <span className="truncate text-[12.5px] text-muted" title={`/l/${p.slug}`}>
            /l/{p.slug}
          </span>
        </span>
        <span className="flex justify-end sm:justify-start">
          <Badge tone={live ? "green" : "gray"} dot>
            {live ? "Live" : "Draft"}
          </Badge>
        </span>
        <span className="hidden text-right text-[13.5px] text-ink tabular-nums sm:block">{n(p.visits)}</span>
        <span className="hidden text-right text-[13.5px] text-ink tabular-nums sm:block">{n(p.signups)}</span>
      </button>
    </li>
  );
}

export function PagesList(props: ViewProps) {
  const { sb, ws, navigate } = props;
  const q = useQuery(listKey(ws.id), () => fetchPages(sb, ws.id));
  const action = useNewPage(props);
  if (q.error && !q.data)
    return (
      <Page title="Landing pages">
        <ErrorNote message={q.error} onRetry={q.reload} />
      </Page>
    );
  if (!q.loaded && !q.data)
    return (
      <Page title="Landing pages">
        <Loading />
      </Page>
    );
  const pages = q.data ?? [];
  if (pages.length === 0)
    return (
      <Page title="Landing pages">
        <ToolIntro title={"Make a landing page.\nOne page that turns visitors into sign-ups."} lead="Say what it's for and Tia writes the first version. Add a form or a booking block, then publish." action={action} sketch="browser" />
      </Page>
    );
  return (
    <Page title="Landing pages" count={pages.length} actions={action}>
      <div className="mx-auto w-full max-w-5xl min-w-0 overflow-hidden rounded-xl bg-card shadow-rest">
        <div aria-hidden="true" className="grid grid-cols-[minmax(0,1fr)_auto] gap-4 border-b border-line px-5 py-2.5 text-[12.5px] text-muted sm:grid-cols-[minmax(0,1fr)_90px_90px_90px]">
          <span>Page</span>
          <span>Status</span>
          <span className="hidden text-right sm:block">Visits</span>
          <span className="hidden text-right sm:block">Sign-ups</span>
        </div>
        <ul aria-label="Landing pages" className="divide-y divide-line">
          {pages.map((p) => (
            <Row key={p.id} p={p} open={() => navigate("pages", p.id)} />
          ))}
        </ul>
      </div>
    </Page>
  );
}
