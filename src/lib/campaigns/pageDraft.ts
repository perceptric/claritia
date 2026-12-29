// What someone typed in a page (a doc, a brief, a task's description) until it's saved. It lives outside the screen, so
// a save that fails or a page that's closed never loses it, and it knows the copy it grew from: when someone else, or
// Tia, saved that page meanwhile, nothing is written until the person picks one. No React, so the tests load it.

import { sameJson } from "../sameJson.ts";
import type { DocJson } from "./shape.ts";

export type Copy = { doc: DocJson | null; rev: number };
export type PageIO = {
  /** The copy the screen has, so most saves need no read first. */
  known: () => Copy | null | undefined;
  read: () => Promise<Copy | null>;
  /** Only lands when the page is still at `rev`. */
  write: (doc: DocJson, rev: number) => Promise<{ rev: number; conflict: boolean }>;
  /** The copy that's on the server now. */
  saved: (c: Copy) => void;
};
export type Draft = { doc: DocJson; /** What it was typed over. */ base: DocJson | null; conflict: boolean; error: string };

/** Saves of other fields (a title, a status) move the rev too: read again and retry this many times. */
const TRIES = 5;

export class PageDrafts {
  private drafts = new Map<string, Draft>();
  private running = new Map<string, Promise<void>>();
  private subs = new Set<() => void>();

  get = (key: string) => this.drafts.get(key);
  subscribe = (fn: () => void) => {
    this.subs.add(fn);
    return () => void this.subs.delete(fn);
  };
  private put(key: string, d: Draft | null) {
    if (d) this.drafts.set(key, d);
    else this.drafts.delete(key);
    for (const fn of [...this.subs]) fn();
  }

  /** `doc` was typed over `base`: keep it, and save it. */
  type(key: string, io: PageIO, doc: DocJson, base: DocJson | null) {
    const before = this.get(key);
    this.put(key, { doc, base: before ? before.base : base, conflict: before?.conflict ?? false, error: "" });
    return this.save(key, io);
  }

  /** One save at a time for a page; what's typed while one is out goes next. */
  save(key: string, io: PageIO): Promise<void> {
    const out =
      this.running.get(key) ??
      this.run(key, io)
        .catch((e) => {
          const d = this.get(key);
          if (d) this.put(key, { ...d, error: e instanceof Error ? e.message : String(e) });
        })
        .finally(() => this.running.delete(key));
    this.running.set(key, out);
    return out;
  }

  private async run(key: string, io: PageIO) {
    let at = io.known();
    for (let n = 0; n < TRIES; ) {
      const d = this.get(key);
      if (!d || d.conflict) return;
      if (!at || !sameJson(at.doc, d.base)) {
        at = await io.read();
        if (!at) throw new Error("This page was deleted.");
        if (!sameJson(at.doc, d.base) && !sameJson(at.doc, d.doc)) return this.put(key, { ...this.get(key)!, conflict: true });
      }
      const r = await io.write(d.doc, at.rev);
      if (r.conflict) {
        at = null;
        n++;
        continue;
      }
      at = { doc: d.doc, rev: r.rev };
      io.saved(at);
      const now = this.get(key);
      if (now) this.put(key, now.doc === d.doc ? null : { ...now, base: d.doc });
    }
    throw new Error("This page is being changed right now. Try again.");
  }

  /** Drop what was typed and show the saved copy. */
  async theirs(key: string, io: PageIO) {
    const c = await io.read();
    if (c) io.saved(c);
    this.put(key, null);
  }

  /** Save what was typed over the other copy. */
  async mine(key: string, io: PageIO) {
    const c = await io.read();
    const d = this.get(key);
    if (!d) return;
    if (c) io.saved(c);
    this.put(key, { ...d, base: c?.doc ?? null, conflict: false });
    return this.save(key, io);
  }
}

/** The app's one set. */
export const drafts = new PageDrafts();
