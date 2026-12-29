"use client";

// A page someone writes in (a doc, a brief, a task's description): what the editor shows, its save, and the line that
// says when it couldn't save or someone else changed it (src/lib/campaigns/pageDraft.ts).

import { useSyncExternalStore } from "react";
import { drafts, type Copy, type PageIO } from "@/lib/campaigns/pageDraft";
import type { DocJson } from "@/lib/campaigns/shape";
import { cache } from "@/lib/queryCache";
import { toast } from "../Toaster";
import { Button, ErrorNote, errorText } from "../ui";

/** `key` is the page's entry in the cache; one that holds more than the page says how to read and change it. */
export function usePage(key: string, server: DocJson | null, given: Pick<PageIO, "read" | "write"> & Partial<PageIO>) {
  const io: PageIO = {
    known: () => cache.get<Copy>(key).data,
    saved: (c) => cache.set<Copy>(key, (prev) => prev! && { ...prev, ...c }),
    ...given,
  };
  const read = () => drafts.get(key);
  const draft = useSyncExternalStore(drafts.subscribe, read, read);
  const pick = (f: () => Promise<void>) => () => void f().catch((e) => toast(errorText(e)));
  return {
    value: draft ? draft.doc : server,
    onSave: (doc: DocJson, _text: string, base: DocJson | null) => drafts.type(key, io, doc, base),
    note: draft?.conflict ? (
      <div role="alert" className="flex min-w-0 flex-wrap items-center gap-2 rounded-[10px] bg-card px-3 py-2 text-[13px] text-body shadow-rest">
        <span className="min-w-0 flex-1">This page changed elsewhere. Your version isn&apos;t saved.</span>
        <Button size="sm" variant="ghost" onClick={pick(() => drafts.theirs(key, io))}>
          Use theirs
        </Button>
        <Button size="sm" variant="ghost" onClick={pick(() => drafts.mine(key, io))}>
          Keep mine
        </Button>
      </div>
    ) : draft?.error ? (
      <ErrorNote message={draft.error} onRetry={() => void drafts.save(key, io)} />
    ) : null,
  };
}
