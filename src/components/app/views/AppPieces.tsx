"use client";

// Pieces of the Apps page for ecommerce, sign-in and website tools (docs/audienceful-gaps-plan.md G3 to G5): the list a
// connected tool's people join, and the steps for adding a Claritia form to a site builder that has nothing to connect.
// Also the page's own card and group (docs/redesign-plan.md R2).

import { useState } from "react";
import { formEmbedCode } from "@/lib/share/embed";
import type { Plat } from "@/lib/share/embed";
import { Select } from "../Select";
import { SELECT, Wizard } from "../Wizard";
import { BrowserPicture } from "../WizardPictures";
import { CodeBox, EmbedSteps } from "../SharePieces";
import { Badge, Button, ErrorNote, errorText, Field, must, useQuery, type ViewProps } from "../ui";
import { Lock } from "../../Icons";

type Sb = ViewProps["sb"];
const NO_LIST = "";

/** The list a connected tool's people join. A list an old newsletter owns isn't offered: the database still keeps it in step with that newsletter's subscribers. */
export function AppListPick({ sb, wsId, sourceId, owner }: { sb: Sb; wsId: string; sourceId: string; owner: boolean }) {
  const [error, setError] = useState("");
  const q = useQuery(`app_list:${sourceId}`, async () => {
    const [lists, pubs, src] = await Promise.all([
      sb.from("lists").select("id, name").eq("workspace_id", wsId).order("name"),
      sb.from("publications").select("list_id").eq("workspace_id", wsId),
      sb.from("sources").select("name, settings").eq("id", sourceId).maybeSingle(),
    ]);
    const taken = new Set(((pubs.data ?? []) as { list_id: string | null }[]).map((p) => p.list_id));
    const s = must(src) as { name: string; settings: Record<string, unknown> } | null;
    return { lists: ((must(lists) ?? []) as { id: string; name: string }[]).filter((l) => !taken.has(l.id)), source: s };
  });
  const current = typeof q.data?.source?.settings.list_id === "string" ? (q.data.source.settings.list_id as string) : NO_LIST;
  const save = async (listId: string) => {
    const s = q.data?.source;
    if (!s) return;
    setError("");
    try {
      const settings = { ...s.settings };
      if (listId) settings.list_id = listId;
      else delete settings.list_id;
      must(await sb.rpc("source_settings_save", { p_id: sourceId, p_name: s.name, p_settings: settings }));
      q.reload();
    } catch (e) {
      setError(errorText(e));
    }
  };
  if (!q.data) return null;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Select<string>
        value={current}
        ariaLabel="List"
        disabled={!owner}
        className="h-7 rounded-sm px-3 text-[13px] shadow-outline"
        options={[{ value: NO_LIST, label: "No list" }, ...q.data.lists.map((l) => ({ value: l.id, label: l.name }))]}
        shown={<span className="min-w-0 wrap-break-word">{q.data.lists.find((l) => l.id === current)?.name ?? "Add to a list"}</span>}
        onChange={(v) => void save(v)}
      />
      <ErrorNote message={error} />
    </div>
  );
}

const PLUGIN = "/downloads/claritia-forms.zip";

/** WordPress and Squarespace: pick a form, copy its code, follow the builder's steps. */
export function SiteGuide({ sb, wsId, kind, label, onClose }: { sb: Sb; wsId: string; kind: Plat; label: string; onClose: () => void }) {
  const forms = useQuery(`site_guide:${wsId}`, async () => (must(await sb.from("forms").select("id, name").eq("workspace_id", wsId).order("name")) ?? []) as { id: string; name: string }[]);
  const [picked, setPicked] = useState("");
  const form = picked || forms.data?.[0]?.id || "";
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return (
    <Wizard title={`Add a form to ${label}`} onClose={onClose} size="lg" stage={<BrowserPicture url="yoursite.com" blank title={forms.data?.find((f) => f.id === form)?.name} shows="embed" />}>
      <div className="flex min-w-0 flex-col gap-4">
        {forms.data && !forms.data.length ? <p className="text-[13px] text-muted">Create a form first.</p> : null}
        {forms.data?.length ? (
          <>
            <Field label="Form">
              <Select<string> value={form} ariaLabel="Form" className={SELECT} options={forms.data.map((f) => ({ value: f.id, label: f.name }))} onChange={setPicked} />
            </Field>
            {kind === "wordpress" ? (
              <div className="flex min-w-0 flex-col gap-2 rounded-[10px] bg-card px-4 py-3.5 shadow-rest">
                <div className="text-[13px] font-medium text-ink">With the plugin</div>
                <ol className="m-0 flex list-decimal flex-col gap-1.5 pl-5 text-[13px] leading-[1.5] text-body">
                  <li>
                    <a href={PLUGIN} download className="text-ink underline underline-offset-2">
                      Download the plugin
                    </a>
                    , then in WordPress open Plugins, Add New, Upload Plugin.
                  </li>
                  <li>Activate it.</li>
                  <li className="wrap-break-word">
                    Add <code className="font-mono text-[12px]">[claritia form=&quot;{form}&quot;]</code> where the form should appear.
                  </li>
                </ol>
              </div>
            ) : null}
            <CodeBox code={formEmbedCode(origin, form, { mode: "inline" })} embed />
            <EmbedSteps plat={kind} over={false} />
          </>
        ) : null}
      </div>
    </Wizard>
  );
}

/** A part of the Apps page: its name over a grid of cards that fills the row. `bare` when the page's title already says it. */
export function AppGroup({ label, bare = false, children }: { label: string; bare?: boolean; children: React.ReactNode }) {
  return (
    <section aria-label={label} className="flex min-w-0 flex-col gap-1.5">
      {bare ? null : <h3 className="text-[14px] font-semibold text-ink">{label}</h3>}
      {/* The cards have no edge of their own, so they reach out by their padding: their logos line up with the name. */}
      <div className="-mx-2.5 grid grid-cols-[repeat(auto-fill,minmax(min(100%,240px),1fr))] gap-x-2 gap-y-0.5">{children}</div>
    </section>
  );
}

/**
 * One app on the Apps page: its logo, its name (a green dot when it's connected), then a few words or the account it
 * uses, and a tag (a plan of its own, an error). The whole card opens the app; `children` is the quick way past that
 * (Connect): on hover and focus where there's a pointer. A touch screen opens the app, where the same button is.
 */
export function AppTile({ logo, name, line, account, on = false, tag, onOpen, children }: { logo: React.ReactNode; name: string; line?: string; account?: string | null; on?: boolean; tag?: React.ReactNode; onOpen: () => void; children?: React.ReactNode }) {
  return (
    <div className="group relative flex min-h-14 min-w-0 items-center gap-3 rounded-lg px-2.5 py-2 transition-transform duration-[150ms] ease-out hover:bg-paper motion-safe:has-[>button:active]:scale-[0.98]">
      <button type="button" aria-label={`About ${name}`} onClick={onOpen} className="absolute inset-0 cursor-pointer rounded-lg focus-visible:shadow-focus" />
      <span className="pointer-events-none relative flex shrink-0 overflow-hidden rounded-lg shadow-chip">{logo}</span>
      <span className="pointer-events-none relative flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
          <span className="min-w-0 text-[14px] leading-5 font-medium break-words text-ink">{name}</span>
          {on ? <span role="img" aria-label="Connected" title="Connected" className="size-1.5 shrink-0 rounded-full bg-sage" /> : null}
          {tag}
        </span>
        {account ? (
          <span className="truncate text-[13px] leading-[18px] text-muted" title={account}>
            {account}
          </span>
        ) : line ? (
          <span className="text-[13px] leading-[18px] break-words text-muted">{line}</span>
        ) : null}
      </span>
      {children ? (
        <div className="absolute top-1/2 right-2.5 z-10 hidden -translate-y-1/2 items-center rounded-sm bg-paper opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:flex">{children}</div>
      ) : null}
    </div>
  );
}

/** A tag on an app card for a plan the app needs: a lock and the plan's name. */
export function PlanTag({ plan }: { plan: string }) {
  return (
    <span className="inline-flex h-5 items-center gap-1 rounded-sm bg-paper-deep px-1.5 text-[12px] font-medium whitespace-nowrap text-muted">
      <Lock size={11} />
      {plan}
    </span>
  );
}

/** One connected app on the Apps page's Connected list. `tone` colors its status; `action` is Manage, or Fix when it needs you. */
export type ConnectedRow = { key: string; logo: React.ReactNode; name: string; line: string; status: string; tone: "green" | "amber" | "red"; when?: string; action: string; onOpen: () => void };

/** The Apps page's Connected list: one card of rows, each a logo, the name and a line, its status, when it last ran, and Manage. */
export function ConnectedList({ rows, bare = false }: { rows: ConnectedRow[]; bare?: boolean }) {
  if (!rows.length) return null;
  return (
    <section aria-label="Connected" className="flex min-w-0 flex-col gap-2.5">
      {bare ? null : <h3 className="text-[14px] font-semibold text-ink">Connected</h3>}
      <div className="overflow-hidden rounded-xl bg-card shadow-rest">
        {rows.map((r) => (
          <div key={r.key} className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-line-light px-4 py-3 last:border-b-0 hover:bg-paper">
            <span className="flex shrink-0 overflow-hidden rounded-md shadow-chip">{r.logo}</span>
            <span className="flex min-w-0 flex-[1_1_calc(100%-44px)] flex-col sm:flex-[1_1_200px]">
              <span className="text-[14px] font-medium break-words text-ink">{r.name}</span>
              <span className="truncate text-[13px] text-muted" title={r.line}>
                {r.line}
              </span>
            </span>
            {/* Set widths where there's room, so the rows line up in columns. */}
            <span className="flex shrink-0 sm:w-24">
              <Badge tone={r.tone} dot>
                {r.status}
              </Badge>
            </span>
            <span className={`shrink-0 text-[13px] text-muted tabular-nums sm:w-32 ${r.when ? "" : "hidden sm:block"}`}>{r.when}</span>
            <span className="ml-auto flex shrink-0 justify-end sm:w-[92px]">
              <Button variant="ghost" size="sm" onClick={r.onOpen}>
                {r.action}
              </Button>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
