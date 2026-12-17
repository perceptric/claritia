"use client";

// Tia docked on the right of a campaign (docs/tia-campaigns-plan.md Part 4): the same chat as Ask Tia, kept per
// campaign (`planId`), with what she made as links under each reply. The page owns the chat (useCampaignTia), so it
// can hand Tia a request ("Change this piece: ") or send one ("Schedule what's ready").

import { useRef, useState } from "react";
import { Plus, X } from "../../Icons";
import { AiMark } from "../Ai";
import { TiaInput, TiaThread, useTiaChat, type TiaChat } from "../AgentBar";
import { IconButton, type Route, type ViewProps } from "../ui";

/** "/campaigns/<id>/piece/<id>" → navigate("campaigns", "<id>/piece/<id>"). */
export const openHref = (navigate: ViewProps["navigate"]) => (href: string) => {
  const [first = "", ...rest] = href.split("?")[0]!.split("/").filter(Boolean);
  navigate(first as Route, rest.join("/"));
};

/** The chat for a campaign (or for a new one, with no planId), calling onChanged after each reply. */
export function useCampaignTia({ session, ws, planId, title, onChanged }: Pick<ViewProps, "session" | "ws"> & { planId?: string; title: string; onChanged?: () => void }) {
  const t = useTiaChat({ session, ws, on: true, page: { route: "campaigns", id: planId ?? "", title }, planId });
  const [seen, setSeen] = useState(0);
  if (t.messages.length !== seen) {
    setSeen(t.messages.length);
    if (seen && t.messages.at(-1)?.role === "assistant") onChanged?.();
  }
  return t;
}

export type TiaHandle = { t: TiaChat; input: React.RefObject<HTMLTextAreaElement | null>; open: boolean; setOpen: (v: boolean) => void };

/** Tia's chat plus what a page needs to hand her a request: the input to focus, and the panel's fold. */
export function useTiaHandle(t: TiaChat): TiaHandle {
  const input = useRef<HTMLTextAreaElement | null>(null);
  const [open, setOpen] = useState(true);
  return { t, input, open, setOpen };
}

/** Puts words in Tia's box and focuses it, the cursor at the end. */
export function handTia(h: TiaHandle, words: string) {
  h.setOpen(true);
  h.t.setText(words);
  requestAnimationFrame(() => {
    const el = h.input.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(words.length, words.length);
  });
}

export function TiaPanel({ h, navigate, title, ideas, placeholder }: { h: TiaHandle; navigate: ViewProps["navigate"]; title: string; ideas: string[]; placeholder?: string }) {
  const { t } = h;
  if (!h.open)
    return (
      <button type="button" onClick={() => h.setOpen(true)} className="press fixed right-4 bottom-4 z-20 flex items-center gap-1.5 rounded-sm bg-card px-3 py-2 text-[13px] font-medium text-ink shadow-hover hover:bg-hover focus-visible:shadow-focus">
        <AiMark size={14} />
        Tia
      </button>
    );
  return (
    <aside aria-label="Tia" className="flex h-full min-h-0 w-full min-w-0 flex-col border-l border-line bg-card lg:w-[380px] lg:shrink-0">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-3">
        <AiMark size={16} />
        <span className="text-[13px] font-semibold text-ink">Tia</span>
        <span className="min-w-0 flex-1 text-[12.5px] break-words text-muted">{title}</span>
        <IconButton label="New chat" onClick={t.fresh}>
          <Plus size={14} />
        </IconButton>
        <IconButton label="Fold Tia away" onClick={() => h.setOpen(false)}>
          <X size={14} />
        </IconButton>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-4 py-4">
        <TiaThread t={t} ideas={ideas} onOpen={openHref(navigate)} />
      </div>
      <div className="shrink-0 border-t border-line p-3">
        <TiaInput t={t} rows={3} inputRef={h.input} placeholder={placeholder} />
      </div>
    </aside>
  );
}
