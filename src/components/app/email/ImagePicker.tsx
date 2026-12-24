"use client";

// An image field in the email builder (docs/design-system.md Part 6): the picture, an upload button and the
// workspace's images to pick from, or a link typed in. Uploads go through /api/assets, which checks each file.

import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { useRef, useState } from "react";
import { Trash, Upload } from "../../Icons";
import { askConfirm } from "../Dialogs";
import { ErrorNote, errorText, must, Spinner, useQuery } from "../ui";
import { Popover, Row, TextIn } from "../forms/controls";
import { UserError } from "@/lib/errors";

export type AssetCtx = {
  session: Session;
  sb: SupabaseClient;
  workspaceId: string;
  /** A number that opens the library when it changes (the canvas: a double-click on a picture, a new Image block). */
  openLibrary?: number;
};
type Asset = { id: string; url: string; name: string; width: number; height: number };

export function ImagePicker({ label, value, onChange, ctx, placeholder }: { label: string; value: string; onChange: (url: string, merge?: string) => void; ctx?: AssetCtx; placeholder?: string }) {
  const file = useRef<HTMLInputElement>(null);
  const lib = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  // Opened from outside: once for each new number.
  const [asked, setAsked] = useState<number | undefined>(undefined);
  if (ctx?.openLibrary !== undefined && ctx.openLibrary !== asked) {
    setAsked(ctx.openLibrary);
    setOpen(true);
  }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The library, from the cache when opened again.
  const assets = useQuery(open && ctx ? `design_assets:${ctx.workspaceId}` : null, async () =>
    (must(await ctx!.sb.from("design_assets").select("id, url, name, width, height").eq("workspace_id", ctx!.workspaceId).order("created_at", { ascending: false }).limit(60)) ?? []) as Asset[],
  );
  const list = assets.data ?? [];

  const upload = async (f: File) => {
    if (!ctx) return;
    setBusy(true);
    setError("");
    try {
      const body = new FormData();
      body.set("workspaceId", ctx.workspaceId);
      body.set("file", f);
      const res = await fetch("/api/assets", { method: "POST", headers: { Authorization: `Bearer ${ctx.session.access_token}` }, body });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) throw data.error ? new UserError(data.error) : new Error(`assets upload ${res.status}`);
      onChange(data.url);
      assets.reload();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (a: Asset) => {
    if (!ctx || !(await askConfirm(`Delete ${a.name || "this image"}`, { body: "Sent emails that use this image will no longer display it.", ok: "Delete", danger: true }))) return;
    setError("");
    try {
      const res = await fetch(`/api/assets?id=${a.id}`, { method: "DELETE", headers: { Authorization: `Bearer ${ctx.session.access_token}` } });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw data.error ? new UserError(data.error) : new Error(`assets delete ${res.status}`);
    } catch (e) {
      setError(errorText(e));
    }
    assets.reload();
  };

  return (
    <div className="flex flex-col gap-1.5">
      <Row label={label}>
        <TextIn label={label} value={value} placeholder={placeholder ?? "https://"} mono onChange={(v) => onChange(v, "src")} />
      </Row>
      {ctx ? (
        <div className="flex items-center gap-1.5 pl-[84px]">
          {value ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value} alt="" className="size-8 shrink-0 rounded-sm border border-line object-cover" />
          ) : null}
          <input
            ref={file}
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void upload(f);
            }}
          />
          <button type="button" disabled={busy} onClick={() => file.current?.click()} className="press inline-flex h-7 items-center gap-1 rounded-sm border border-line-strong px-2.5 text-[12px] text-ink hover:border-ink disabled:opacity-50">
            {busy ? <Spinner size={11} /> : <Upload size={11} />}
            {busy ? "Uploading…" : "Upload"}
          </button>
          <button ref={lib} type="button" aria-haspopup="dialog" onClick={() => setOpen((o) => !o)} className="press inline-flex h-7 items-center rounded-sm border border-line-strong px-2.5 text-[12px] text-ink hover:border-ink">
            Library
          </button>
          <Popover anchor={lib} open={open} onClose={() => setOpen(false)} label="Images" width={288}>
            {assets.error ? (
              <ErrorNote message={assets.error} onRetry={assets.reload} className="m-1" />
            ) : list.length ? (
              <div className="grid max-h-[300px] grid-cols-3 gap-1.5 overflow-y-auto p-1">
                {list.map((a) => (
                  <div key={a.id} className="group relative">
                    <button
                      type="button"
                      title={a.name || `${a.width} by ${a.height}`}
                      onClick={() => {
                        onChange(a.url);
                        setOpen(false);
                      }}
                      className="block aspect-square w-full overflow-hidden rounded-sm border border-line hover:border-ink"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={a.url} alt={a.name} loading="lazy" decoding="async" className="size-full object-cover" />
                    </button>
                    <button type="button" aria-label={`Delete ${a.name || "image"}`} title="Delete" onClick={() => void remove(a)} className="press absolute top-1 right-1 flex size-6 items-center justify-center rounded-full bg-card text-muted opacity-0 shadow-float group-hover:opacity-100 hover:text-rose focus:opacity-100">
                      <Trash size={11} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="px-3 py-6 text-center text-[13px] text-muted">No images yet</p>
            )}
          </Popover>
        </div>
      ) : null}
      <ErrorNote message={error} onClose={() => setError("")} className="ml-[84px]" />
    </div>
  );
}
