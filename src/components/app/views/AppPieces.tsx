"use client";

// Pieces of the Apps page for ecommerce, sign-in and website tools (docs/audienceful-gaps-plan.md G3 to G5): the list a
// connected tool's people join, and the steps for adding a Claritia form to a site builder that has nothing to connect.

import { useState } from "react";
import { formEmbedCode } from "@/lib/share/embed";
import type { Plat } from "@/lib/share/embed";
import { Select } from "../Select";
import { Sheet } from "../Sheet";
import { CodeBox, EmbedSteps } from "../SharePieces";
import { ErrorNote, errorText, Field, must, useQuery, type ViewProps } from "../ui";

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
        className="h-7 rounded-sm px-3 text-[12.5px] shadow-outline"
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
    <Sheet title={`Add a form to ${label}`} onClose={onClose}>
      <div className="flex min-w-0 flex-col gap-4 p-5">
        {forms.data && !forms.data.length ? <p className="text-[13px] text-muted">Make a form first.</p> : null}
        {forms.data?.length ? (
          <>
            <Field label="Form">
              <Select<string> value={form} ariaLabel="Form" options={forms.data.map((f) => ({ value: f.id, label: f.name }))} onChange={setPicked} />
            </Field>
            {kind === "wordpress" ? (
              <div className="flex min-w-0 flex-col gap-2 rounded-[10px] bg-card px-4 py-3.5 shadow-rest">
                <div className="text-[13px] font-medium text-ink">With the plugin</div>
                <ol className="m-0 flex list-decimal flex-col gap-1.5 pl-5 text-[13px] leading-[1.5] text-body">
                  <li>
                    <a href={PLUGIN} download className="text-ink underline underline-offset-2">
                      Download the plugin
                    </a>
                    , then in WordPress go to Plugins, Add New, Upload Plugin.
                  </li>
                  <li>Activate it.</li>
                  <li className="wrap-break-word">
                    Add <code className="font-mono text-[12px]">[claritia form=&quot;{form}&quot;]</code> where the form goes.
                  </li>
                </ol>
              </div>
            ) : null}
            <CodeBox code={formEmbedCode(origin, form, { mode: "inline" })} embed />
            <EmbedSteps plat={kind} over={false} />
          </>
        ) : null}
      </div>
    </Sheet>
  );
}
