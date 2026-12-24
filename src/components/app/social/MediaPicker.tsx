"use client";

// The pictures and videos on a social post (docs/social-plan.md): what's picked, in order, and a picker of the team's
// library with Upload. An upload goes to Claritia's own pictures first, then into the library from its link.

import { useRef, useState } from "react";
import type { PostMedia } from "@/lib/social/shape";
import { ArrowLeft, Check, ImageIcon, Plus, X } from "../../Icons";
import { Popover } from "../FilterBar";
import { Button, ErrorNote, errorText, getJson, Loading, postJson, useQuery, type ViewProps } from "../ui";
import { PostPicture } from "./parts";

const LIBRARY_STALE_MS = 300_000;
const FIRST = 48;
const WIDTH = 380;

export function useLibrary({ session, ws }: Pick<ViewProps, "session" | "ws">, on: boolean) {
  return useQuery(on ? `social-media:${ws.id}` : null, () => getJson<{ media: PostMedia[] }>(session, `/api/social/media?workspaceId=${ws.id}`), { staleMs: LIBRARY_STALE_MS });
}

export function MediaRow({ media, editable, remove, first, add }: { media: PostMedia[]; editable: boolean; remove: (id: string) => void; first: (id: string) => void; add: (anchor: HTMLElement) => void }) {
  return (
    <ul className="flex min-w-0 flex-wrap gap-2">
      {media.map((m, n) => (
        <li key={m.id} className="group relative">
          <PostPicture media={m} small className="size-[84px] rounded-lg shadow-rest" />
          {editable ? (
            <span className="absolute inset-x-1 top-1 flex justify-between gap-1 opacity-0 transition-opacity duration-[150ms] group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
              {n ? (
                <button type="button" aria-label="Move to first" title="Move to first" onClick={() => first(m.id)} className="press grid size-6 place-content-center rounded-full bg-card text-ink shadow-float outline-none focus-visible:shadow-focus">
                  <ArrowLeft size={12} />
                </button>
              ) : (
                <span />
              )}
              <button type="button" aria-label={`Remove ${m.alt || m.name || "picture"}`} title="Remove" onClick={() => remove(m.id)} className="press grid size-6 place-content-center rounded-full bg-card text-ink shadow-float outline-none focus-visible:shadow-focus">
                <X size={12} />
              </button>
            </span>
          ) : null}
        </li>
      ))}
      {editable ? (
        <li>
          <button type="button" onClick={(e) => add(e.currentTarget)} className="press flex size-[84px] flex-col items-center justify-center gap-1.5 rounded-lg bg-paper text-[12px] text-muted shadow-input outline-none hover:text-ink hover:shadow-input-hover focus-visible:shadow-focus">
            {media.length ? <Plus size={16} /> : <ImageIcon size={18} />}
            Add
          </button>
        </li>
      ) : null}
    </ul>
  );
}

export function MediaPicker({ session, ws, anchor, picked, onPick, onClose }: Pick<ViewProps, "session" | "ws"> & { anchor: HTMLElement; picked: string[]; /** A picture turned on or off. */ onPick: (m: PostMedia) => void; onClose: () => void }) {
  const q = useLibrary({ session, ws }, true);
  const [count, setCount] = useState(FIRST);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const file = useRef<HTMLInputElement>(null);

  const upload = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    setError("");
    try {
      const body = new FormData();
      body.set("workspaceId", ws.id);
      body.set("file", f);
      const r = await fetch("/api/assets", { method: "POST", headers: { Authorization: `Bearer ${session.access_token}` }, body });
      const saved = (await r.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!r.ok || !saved.url) throw new Error(saved.error ?? "The picture didn't upload. Try again.");
      const { media } = await postJson<{ media: PostMedia }>(session, "/api/social/media", { workspaceId: ws.id, url: saved.url });
      const added = { ...media, url: media.url ?? saved.url };
      q.set((d) => ({ media: [added, ...(d?.media ?? [])] }));
      onPick(added);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  };

  const all = q.data?.media ?? [];
  return (
    <Popover anchor={anchor} onClose={onClose} width={WIDTH}>
      <div role="group" aria-label="Library" className="flex min-w-0 flex-col gap-3 p-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="flex-1 text-[14px] font-semibold text-ink">Library</span>
          <input ref={file} type="file" accept="image/png,image/jpeg,image/gif,image/webp" aria-label="Upload a picture" className="hidden" onChange={(e) => void upload(e.target.files?.[0])} />
          <Button size="sm" variant="ghost" busy={busy} onClick={() => file.current?.click()}>
            Upload
          </Button>
        </div>
        <ErrorNote message={error || q.error} onClose={error ? () => setError("") : undefined} onRetry={!error && q.error ? q.reload : undefined} />
        {!q.data && !q.error ? <Loading /> : null}
        {q.data && !all.length ? <p className="pb-1 text-[13px] text-muted">No pictures yet.</p> : null}
        {all.length ? (
          <ul className="grid max-h-[330px] min-w-0 grid-cols-4 gap-1.5 overflow-y-auto p-0.5">
            {all.slice(0, count).map((m) => {
              const on = picked.includes(m.id);
              return (
                <li key={m.id} className="min-w-0">
                  <button type="button" aria-pressed={on} aria-label={m.alt || m.name || "Picture"} title={m.alt || m.name} onClick={() => onPick(m)} className={`press relative block w-full overflow-hidden rounded-md outline-none focus-visible:shadow-focus ${on ? "shadow-picked" : ""}`}>
                    <PostPicture media={m} small className="aspect-square w-full" />
                    {on ? (
                      <span className="absolute top-1 right-1 grid size-5 place-content-center rounded-full bg-tile text-ink shadow-tile">
                        <Check size={12} />
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
        {all.length > count ? (
          <Button size="sm" variant="ghost" onClick={() => setCount(count + FIRST)}>
            Show more
          </Button>
        ) : null}
      </div>
    </Popover>
  );
}
