"use client";

// Shared parts: teammates with their names and photos, a dialog frame for the few questions that need more than
// askText, and the time now moving each minute.

import { createPortal } from "react-dom";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { X } from "../Icons";
import { Avatar, IconButton, must, useQuery } from "./ui";
import { workspacePeople } from "./shared";

/** How long the people list is kept. */
const PEOPLE_STALE_MS = 60_000;
/** useNow moves once a minute. */
const MINUTE_MS = 60_000;

export type Person = { id: string; email: string; role: "owner" | "member"; name: string; photo: string | null };

/** Teammates, with the name and photo they set on their profile (booking_profiles, kept from Scheduling). */
export function usePeople(sb: SupabaseClient, ws: string) {
  return useQuery(`people:${ws}`, async () => {
    const [people, profiles] = await Promise.all([workspacePeople(sb, ws), sb.from("booking_profiles").select("user_id, name, photo_url").eq("workspace_id", ws)]);
    const prof = new Map(((must(profiles) ?? []) as { user_id: string; name: string; photo_url: string | null }[]).map((p) => [p.user_id, p]));
    const list = people.map((p): Person => {
      const b = prof.get(p.id);
      // The name before the @ when no profile name is set.
      return { ...p, name: b?.name || p.email.replace(/@.*/, ""), photo: b?.photo_url ?? null };
    });
    return { list, byId: new Map(list.map((p) => [p.id, p])) };
  }, { staleMs: PEOPLE_STALE_MS });
}

/** A person's photo, or their initials. */
export function PersonAvatar({ person, label, size = 24 }: { person?: Person | null; label?: string; size?: number }) {
  if (person?.photo)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={person.photo} alt="" width={size} height={size} loading="lazy" decoding="async" className="shrink-0 rounded-full object-cover ring-2 ring-paper" style={{ width: size, height: size }} />;
  return <Avatar label={person?.name || person?.email || label || "?"} size={size} />;
}

/** A dialog in the app's style, for questions with more than one field. Escape or a click outside closes it. */
export function Modal({ title, onClose, children, footer, wide = false }: { title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  // On the page's body: inside a panel that slides in, a fixed box would be held to the panel.
  const node = (
    <div className="anim-fade fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-scrim px-4 py-[10vh]" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.stopPropagation()} className={`anim-rise-sm w-full overflow-hidden rounded-2xl bg-card shadow-float ${wide ? "max-w-2xl" : "max-w-md"}`}>
        <div className="flex items-center gap-2 px-6 pt-5">
          <h2 className="flex-1 text-[20px] leading-tight font-semibold tracking-[-0.02em]">{title}</h2>
          <IconButton label="Close" onClick={onClose} className="-mr-2">
            <X size={15} />
          </IconButton>
        </div>
        <div className="px-6 pt-4 pb-5">{children}</div>
        {footer ? <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-6 py-4">{footer}</div> : null}
      </div>
    </div>
  );
  return typeof document === "undefined" ? node : createPortal(node, document.body);
}

/** The time now, moving on each minute. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), MINUTE_MS);
    return () => clearInterval(t);
  }, []);
  return now;
}
