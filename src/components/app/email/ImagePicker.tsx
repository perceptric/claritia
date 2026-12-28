"use client";

// An image field in the email builder (docs/design-system.md Part 6): a wide place to drop a picture or click to upload
// one, then the picture itself, with the workspace's library and a typed link under it. Uploads go through /api/assets,
// which checks each file.

import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "react";
import { Trash, Upload } from "../../Icons";
import { askConfirm } from "../Dialogs";
import { ErrorNote, errorText, must, Spinner, useQuery } from "../ui";
import { Popover, TextIn } from "../forms/controls";
import { UserError } from "@/lib/errors";
import type { EmailDoc } from "@/lib/design/email/doc";
import { IMAGE_TYPES, uploadImage } from "./uploadImage";

export type AssetCtx = {
  session: Session;
  sb: SupabaseClient;
  workspaceId: string;
  /** A number that opens the picker when it changes (the canvas: a double-click on a picture): the library, or the
   *  computer's files while there's no picture. */
  openLibrary?: number;
  /** The email as it is now. An upload takes a while, and must not bring back the email it started from. */
  latest?: () => EmailDoc | null;
};
type Asset = { id: string; url: string; name: string; width: number; height: number };

const BTN = "press inline-flex h-7 items-center gap-1 rounded-sm border border-line-strong px-2.5 text-[12px] text-ink hover:border-ink disabled:opacity-50";

export function ImagePicker({
  label,
  value,
  onChange,
  ctx,
  placeholder,
}: {
  label: string;
  value: string;
  /** `width` is the picture's own, when it's known. */
  onChange: (url: string, merge?: string, width?: number) => void;
  ctx?: AssetCtx;
  /** What shows while it's empty, when that's something (the brand's logo). */
  placeholder?: string;
}) {
  const file = useRef<HTMLInputElement>(null);
  const lib = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [linking, setLinking] = useState(false);
  const [over, setOver] = useState(false);
  // An upload ends with the field's newest onChange, never the one from when it began.
  const change = useRef(onChange);
  useEffect(() => {
    change.current = onChange;
  });
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);
  // Opened from outside, once for each new number: the library, or the computer's files while there's nothing here.
  const ask = ctx?.openLibrary;
  const filled = !!(value || placeholder);
  const [asked, setAsked] = useState<number | undefined>(undefined);
  if (ask !== undefined && ask !== asked) {
    setAsked(ask);
    if (filled) setOpen(true);
  }
  const picked = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (ask === undefined || ask === picked.current) return;
    picked.current = ask;
    if (!filled) file.current?.click();
  }, [ask, filled]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The library, from the cache when opened again.
  const assets = useQuery(open && ctx ? `design_assets:${ctx.workspaceId}` : null, async () =>
    (must(await ctx!.sb.from("design_assets").select("id, url, name, width, height").eq("workspace_id", ctx!.workspaceId).order("created_at", { ascending: false }).limit(60)) ?? []) as Asset[],
  );
  const list = assets.data ?? [];

  const upload = async (f: File | undefined) => {
    if (!ctx || !f || busy) return;
    setBusy(true);
    setError("");
    try {
      const up = await uploadImage(ctx.session, ctx.workspaceId, f);
      // Gone by now, with no way to read the email as it is: the picture is in the library.
      if (here.current || ctx.latest) change.current(up.url, undefined, up.width);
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

  const link = <TextIn label={`${label} link`} value={value} placeholder="https://" mono onChange={(v) => onChange(v, "src")} />;
  if (!ctx)
    return (
      <div className="flex flex-col gap-1.5">
        <span className="text-[12px] text-muted">{label}</span>
        {link}
      </div>
    );
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[12px] text-muted">{label}</span>
      <button
        type="button"
        aria-label={value ? `Replace ${label.toLowerCase()}` : `Upload ${label.toLowerCase()}`}
        disabled={busy}
        onClick={() => file.current?.click()}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setOver(false);
          void upload(e.dataTransfer.files[0]);
        }}
        className={`group relative flex w-full items-center justify-center overflow-hidden rounded-md bg-paper-deep outline-none focus-visible:shadow-focus ${value ? "min-h-20 border border-line" : `h-[132px] border border-dashed ${over ? "border-ink" : "border-line-strong hover:border-ink"}`}`}
      >
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt="" className="max-h-[180px] max-w-full object-contain" />
        ) : null}
        <span
          className={`flex flex-col items-center justify-center gap-1 px-3 text-center text-[13px] ${value ? `absolute inset-0 text-paper transition-opacity ${busy || over ? "bg-ink/60 opacity-100" : "bg-ink/60 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"}` : "text-ink"}`}
        >
          {busy ? <Spinner size={16} /> : <Upload size={16} />}
          <span className="font-medium">{busy ? "Uploading…" : over ? "Drop image" : value ? "Replace" : "Upload or drop an image"}</span>
          {!value && !busy && placeholder ? <span className="text-[12px] text-muted">{placeholder}</span> : null}
        </span>
      </button>
      <input
        ref={file}
        type="file"
        accept={IMAGE_TYPES}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          void upload(f);
        }}
      />
      <div className="flex items-center gap-1.5">
          <button ref={lib} type="button" aria-haspopup="dialog" onClick={() => setOpen((o) => !o)} className={BTN}>
            Library
          </button>
          <button type="button" aria-expanded={linking} onClick={() => setLinking((v) => !v)} className={BTN}>
            Image URL
          </button>
          <span className="flex-1" />
          {value ? (
            <button type="button" aria-label={`Remove ${label.toLowerCase()}`} title="Remove" onClick={() => onChange("")} className="press flex size-7 items-center justify-center rounded-full text-muted hover:bg-rose-wash hover:text-rose">
              <Trash size={12} />
            </button>
          ) : null}
          <Popover anchor={lib} open={open} onClose={() => setOpen(false)} label="Images" width={360}>
            {assets.error ? (
              <ErrorNote message={assets.error} onRetry={assets.reload} className="m-1" />
            ) : list.length ? (
              <div className="grid max-h-[380px] grid-cols-3 gap-1.5 overflow-y-auto p-1">
                {list.map((a) => (
                  <div key={a.id} className="group relative">
                    <button
                      type="button"
                      title={a.name || `${a.width} by ${a.height}`}
                      onClick={() => {
                        onChange(a.url, undefined, a.width);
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
      {linking ? link : null}
      <ErrorNote message={error} onClose={() => setError("")} />
    </div>
  );
}
