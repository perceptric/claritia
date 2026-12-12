"use client";

// Live editing on the email canvas (docs/optimize-plan.md O4): who else has this group open, their cursors, which
// email each is changing, and that email as they change it. On when the web app has COLLAB_URL; otherwise every
// part is empty and the canvas works alone. Cursors live in their own small store, so a moving pointer redraws the
// cursors and nothing else.

import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  connectCollab,
  getCollabUrl,
  type ChangedWhat,
  type Collab,
  type Peer,
} from "@/lib/collab/client";

export type CursorMap = Record<string, { x: number; y: number }>;
type Listener = () => void;

/** The cursors of the others, outside React state. */
export function cursorStore() {
  let map: CursorMap = {};
  const listeners = new Set<Listener>();
  return {
    set: (id: string, at: { x: number; y: number } | null) => {
      const next = { ...map };
      if (at) next[id] = at;
      else delete next[id];
      map = next;
      listeners.forEach((l) => l());
    },
    clear: () => {
      map = {};
      listeners.forEach((l) => l());
    },
    get: () => map,
    subscribe: (l: Listener) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
  };
}
export type CursorStore = ReturnType<typeof cursorStore>;

export function useCollab({
  sb,
  ws,
  group,
  onChanged,
  onDenied,
}: {
  sb: SupabaseClient;
  ws: string;
  group: string;
  onChanged?: (what: ChangedWhat, email: string | null) => void;
  onDenied?: (email: string, by: Peer) => void;
}) {
  const [peers, setPeers] = useState<Peer[]>([]);
  const [held, setHeld] = useState<Record<string, Peer>>({});
  const [docs, setDocs] = useState<Record<string, unknown>>({});
  const [me, setMe] = useState<Peer | null>(null);
  const cursors = useMemo(() => cursorStore(), []);
  const conn = useRef<Collab | null>(null);
  const handlers = useRef({ onChanged, onDenied });
  useEffect(() => {
    handlers.current = { onChanged, onDenied };
  });

  useEffect(() => {
    const url = getCollabUrl();
    if (!url || !group) return;
    const c = connectCollab({
      url,
      workspace: ws,
      group,
      token: async () =>
        (await sb.auth.getSession()).data.session?.access_token ?? null,
      events: {
        onRoom: (r) => {
          setMe(r.me);
          setPeers(r.peers);
          // Claims by my other tabs count as someone else's: the database decides between them anyway.
          const next: Record<string, Peer> = Object.fromEntries(
            r.claims
              .filter((k) => k.by.id !== r.me?.id)
              .map((k) => [k.email, k.by]),
          );
          setHeld(next);
          // A live copy goes once its email is free again: by then their save came ("saved" read the rows again).
          setDocs((d) => {
            const kept = Object.fromEntries(
              Object.entries(d).filter(([email]) => email in next),
            );
            return Object.keys(kept).length === Object.keys(d).length ? d : kept;
          });
          if (!r.me) cursors.clear();
        },
        onCursor: (id, at) => cursors.set(id, at),
        onDoc: (_id, email, doc) => setDocs((d) => ({ ...d, [email]: doc })),
        onChanged: (_id, what, email) =>
          handlers.current.onChanged?.(what, email),
        onDenied: (email, by) => handlers.current.onDenied?.(email, by),
      },
    });
    conn.current = c;
    return () => {
      c.close();
      conn.current = null;
      cursors.clear();
      setPeers([]);
      setHeld({});
      setDocs({});
    };
  }, [sb, ws, group, cursors]);

  const heldIds = useMemo(() => Object.keys(held), [held]);
  return {
    on: !!getCollabUrl(),
    me,
    peers,
    /** Email id → the person changing it (not me). */
    held,
    heldIds,
    /** Email id → its document as someone else is changing it. */
    docs,
    dropDoc: (email: string) =>
      setDocs((d) => {
        if (!(email in d)) return d;
        const next = { ...d };
        delete next[email];
        return next;
      }),
    cursors,
    cursor: (at: { x: number; y: number } | null) => conn.current?.cursor(at),
    doc: (email: string, doc: unknown) => conn.current?.doc(email, doc),
    release: (email: string) => conn.current?.release(email),
    changed: (what: ChangedWhat, email: string | null) =>
      conn.current?.changed(what, email),
  };
}
export type CanvasCollab = ReturnType<typeof useCollab>;
