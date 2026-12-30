"use client";

// Emails › Automations, the workflows (docs/workflows.md): /emails/automations and /emails/automations/<id> are the
// folders with one workflow open (Home.tsx); /emails/automations/new picks a complete workflow (?use=<key> opens its
// setup, ?style=<id> in that style; docs/b2b-workflows.md) or a starting point (?template=<key> opens that one; ?folder=<id> files it in that folder; ?form=<id>
// starts a form template on that form).

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { OWN_LOOK } from "@/lib/brandStart";
import { isTheme } from "@/lib/forms/gallery/themes";
import { lastDay, NICHES, RECIPES, recipeByKey, startsOf, type Recipe } from "@/lib/workflows/recipes";
import { photoSrc } from "@/lib/workflows/recipes/photos";
import { TEMPLATES, templateByKey } from "@/lib/workflows/templates";
import { emptyBody, type Body } from "@/lib/workflows/types";
import { Branch, Clock, FormIcon, ListIcon, Mail } from "../../Icons";
import { ErrorNote, errorText, Loading, Page, Spinner, type ViewProps } from "../ui";
import { ConnectApp } from "./ConnectApp";
import { WorkflowsHome } from "./Home";
import { isUuid } from "@/lib/uuid";
import { dbError } from "@/lib/errors";

// Loaded when a workflow is picked: the form templates it reads stay out of every Emails page.
const RecipeSetup = dynamic(() => import("./RecipeSetup").then((m) => m.RecipeSetup), { ssr: false });

export function WorkflowsView(p: ViewProps & { describe?: (done: () => void, tx: boolean) => React.ReactNode }) {
  if (p.id === "new") return <NewPage {...p} />;
  // Connect your app (docs/connect-your-app.md), over the list.
  if (p.id === "connect")
    return (
      <>
        <WorkflowsHome {...p} id="" />
        <ConnectApp sb={p.sb} ws={p.ws} session={p.session} role={p.role} navigate={p.navigate} onClose={() => p.navigate("workflows")} />
      </>
    );
  return <WorkflowsHome {...p} />;
}

/** The picker, with the setup of the complete workflow the address names over it. */
function NewPage(p: ViewProps) {
  const asked = () => {
    const q = typeof window === "undefined" ? null : new URLSearchParams(window.location.search);
    const style = q?.get("style") ?? null;
    return { use: recipeByKey(q?.get("use")) ?? null, style: isTheme(style) || style === OWN_LOOK ? style : null, folder: q?.get("folder") ?? null };
  };
  const [at, setAt] = useState(asked);
  useEffect(() => {
    const back = () => setAt(asked());
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  const go = (use: Recipe | null) => {
    setAt({ ...at, use, style: null });
    p.navigate("workflows", "new", new URLSearchParams({ ...(use ? { use: use.key } : {}), ...(at.folder ? { folder: at.folder } : {}) }).toString() || undefined);
  };
  return (
    <>
      <TemplatePicker {...p} onUse={go} />
      {at.use ? <RecipeSetup key={at.use.key} recipe={at.use} start={at.style} folder={at.folder} me={p.session.user.id} sb={p.sb} ws={p.ws} session={p.session} navigate={p.navigate} onClose={() => go(null)} /> : null}
    </>
  );
}

function RecipeCard({ r, onClick }: { r: Recipe; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="lift anim-rise group flex min-w-0 flex-col overflow-hidden rounded-2xl bg-card text-left shadow-rest">
      <span className="relative block h-40 w-full shrink-0 overflow-hidden bg-paper">
        {/* eslint-disable-next-line @next/next/no-img-element -- a ready-sized photo on our own site */}
        <img src={photoSrc(r.photo)} alt="" loading="lazy" className="size-full object-cover transition-transform duration-[var(--duration-slow)] ease-out group-hover:scale-[1.03] motion-reduce:transition-none" />
        <span className="absolute top-3 left-3 rounded-full bg-card px-2.5 py-1 text-[12px] font-medium text-ink shadow-chip">{r.who}</span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1.5 p-5">
        <span className="text-[16px] font-semibold tracking-[-0.01em] break-words text-ink">{r.name}</span>
        <span className="text-[13px] leading-5 break-words text-muted">{r.line}</span>
        <span className="mt-auto flex flex-wrap gap-x-4 gap-y-1 pt-3 text-[12px] text-body">
          <span className="inline-flex items-center gap-1.5">{r.form ? <FormIcon size={13} /> : <ListIcon size={13} />} {r.form ? "Form" : startsOf(r).length > 1 ? "List or API" : "List"}</span>
          <span className="inline-flex items-center gap-1.5"><Mail size={13} /> {`${r.emails.length} emails`}</span>
          <span className="inline-flex items-center gap-1.5"><Clock size={13} /> {`${lastDay(r.steps)} days`}</span>
        </span>
      </span>
    </button>
  );
}

const HEAD = "mb-3 text-[14px] font-semibold text-ink";

const ALL = "All";
/** Who they're for, one at a time; every one until then. */
function Niches({ value, onPick }: { value: string; onPick: (who: string) => void }) {
  return (
    <div role="radiogroup" aria-label="Industry" className="mb-4 flex flex-wrap gap-1.5">
      {[ALL, ...NICHES].map((who) => (
        <button key={who} type="button" role="radio" aria-checked={value === who} onClick={() => onPick(who)} className={`press inline-flex min-h-11 items-center rounded-full px-3.5 text-[13px] font-medium sm:min-h-9 ${value === who ? "bg-card text-ink shadow-chip" : "text-body hover:text-ink"}`}>
          {who}
        </button>
      ))}
    </div>
  );
}

function TemplatePicker({ sb, ws, navigate, onUse }: ViewProps & { onUse: (r: Recipe) => void }) {
  const [who, setWho] = useState(ALL);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const make = useCallback(
    async (name: string, body: Body) => {
      const { data, error: e } = await sb.rpc("workflow_save", { p_ws: ws.id, p_id: null, p_name: name, p_draft: body, p_revision: null });
      if (e) throw dbError(e);
      const id = (data as { id: string }).id;
      // ?folder=<id> (a folder's + in the tree) files it there.
      const folder = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("folder");
      if (folder) await sb.rpc("workflow_set_folder", { p_ws: ws.id, p_id: id, p_folder: folder });
      navigate("workflows", id);
    },
    [sb, ws.id, navigate],
  );
  const create = (key: string, name: string, body: Body) => {
    setBusy(key);
    setError("");
    make(name, body).catch((e) => {
      setError(errorText(e));
      setBusy(null);
    });
  };
  // ?template=<key> makes that one at once; ?form=<id> (Form Studio's New follow-up)
  // starts it on that form.
  const [asked] = useState(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("template")));
  const [form] = useState(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("form")));
  useEffect(() => {
    const t = asked ? templateByKey(asked) : undefined;
    if (!t) return;
    const body = t.body();
    if (form && isUuid(form) && "forms" in body.trigger) body.trigger = { ...body.trigger, forms: [form] };
    make(t.name, body).catch((e) => setError(errorText(e)));
  }, [asked, form, make]);

  if (asked && templateByKey(asked) && !error)
    return (
      <Page title="New workflow" back={{ label: "Workflows", onClick: () => navigate("workflows") }}>
        <Loading />
      </Page>
    );
  return (
    <Page icon={<Branch size={16} />} title="New workflow" back={{ label: "Workflows", onClick: () => navigate("workflows") }}>
      <ErrorNote message={error} className="mb-3" />
      <h2 className={HEAD}>Complete workflows</h2>
      <Niches value={who} onPick={setWho} />
      <div className="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {RECIPES.filter((r) => who === ALL || r.who === who).map((r) => (
          <RecipeCard key={r.key} r={r} onClick={() => onUse(r)} />
        ))}
      </div>
      <h2 className={HEAD}>Starting points</h2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <Card name="Start blank" line="Trigger only" disabled={!!busy} busy={busy === "blank"} onClick={() => create("blank", "Untitled workflow", emptyBody())} />
        {TEMPLATES.map((t) => (
          <Card key={t.key} name={t.name} line={t.line} disabled={!!busy} busy={busy === t.key} onClick={() => create(t.key, t.name, t.body())} />
        ))}
      </div>
    </Page>
  );
}

function Card({ name, line, onClick, disabled, busy }: { name: string; line: string; onClick: () => void; disabled: boolean; busy: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-busy={busy || undefined}
      className={`lift anim-rise flex flex-col gap-1 rounded-2xl bg-card shadow-rest p-5 text-left ${busy ? "cursor-progress" : "disabled:opacity-60"}`}
    >
      <span className="flex items-center gap-2 text-[14px] font-semibold tracking-[-0.01em] text-ink">
        {busy ? <Spinner size={12} /> : null}
        {name}
      </span>
      <span className="text-[13px] text-muted">{line}</span>
    </button>
  );
}
