"use client";

// Tia on Campaigns and Social (docs/tia-campaigns-plan.md Part 4): the same chat as Ask Tia, kept per campaign
// (`planId`), with what she made as links under each reply. Folded, she's the Ask Tia box at the foot of the page,
// like every other page; asking (or a page handing her a request) opens her chat in a column on the right, beside
// the page and never over it. The page owns the chat (useCampaignTia), so it can hand Tia a request ("Change this
// piece: ") or send one ("Schedule what's ready").

import { useRef, useState } from "react";
import { Plus, X } from "../../Icons";
import { AiAvatar } from "../Ai";
import {
  openHref,
  TiaInput,
  TiaThread,
  useTiaChat,
  type TiaChat,
} from "../AgentBar";
import { IconButton, type ViewProps } from "../ui";

export { openHref };

/** The chat for a campaign (or for a new one, with no planId), calling onChanged after each reply. */
export function useCampaignTia({
  session,
  ws,
  planId,
  title,
  onChanged,
}: Pick<ViewProps, "session" | "ws"> & {
  planId?: string;
  title: string;
  onChanged?: () => void;
}) {
  const t = useTiaChat({
    session,
    ws,
    on: true,
    page: { route: "campaigns", id: planId ?? "", title },
    planId,
  });
  const [seen, setSeen] = useState(0);
  if (t.messages.length !== seen) {
    setSeen(t.messages.length);
    if (seen && t.messages.at(-1)?.role === "assistant") onChanged?.();
  }
  return t;
}

export type TiaHandle = {
  t: TiaChat;
  input: React.RefObject<HTMLTextAreaElement | null>;
  open: boolean;
  setOpen: (v: boolean) => void;
};

/** Tia's chat plus what a page needs to hand her a request: the input to focus, and the panel's fold (shut at first). */
export function useTiaHandle(t: TiaChat): TiaHandle {
  const input = useRef<HTMLTextAreaElement | null>(null);
  const [open, setOpen] = useState(false);
  // A request the page sends (Write it, Schedule) opens the chat, where the answer comes in.
  const busy = !!t.busy;
  const [wasBusy, setWasBusy] = useState(busy);
  if (busy !== wasBusy) {
    setWasBusy(busy);
    if (busy) setOpen(true);
  }
  return { t, input, open, setOpen };
}

/** The chat as a folded box uses it: asking opens the panel first. */
export function askOpens(h: TiaHandle): TiaChat {
  return {
    ...h.t,
    ask: async (words: string) => {
      if (!words.trim() || h.t.busy) return;
      h.setOpen(true);
      await h.t.ask(words);
    },
  };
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

export function TiaPanel({
  h,
  navigate,
  title,
  ideas,
  placeholder,
  box = true,
}: {
  h: TiaHandle;
  navigate: ViewProps["navigate"];
  title: string;
  ideas: string[];
  placeholder?: string;
  /** The folded box at the foot; off where the page holds its own (Campaigns' first prompt). */
  box?: boolean;
}) {
  const { t } = h;
  if (!h.open)
    return box ? (
      <div data-tia-foot="" className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex justify-center px-3 pb-3 md:px-4 md:pb-4">
        <div className="anim-rise-sm pointer-events-auto w-full max-w-[600px]">
          <TiaInput
            t={askOpens(h)}
            inputRef={h.input}
            compact
            placeholder={placeholder ?? `Ask Tia about ${title}`}
            className="shadow-hover dark:bg-chip"
          />
        </div>
      </div>
    ) : null;
  return (
    <aside
      aria-label="Tia"
      onKeyDown={(e) => e.key === "Escape" && h.setOpen(false)}
      className="flex h-full min-h-0 w-full min-w-0 flex-col border-l border-line bg-card lg:w-[380px] lg:shrink-0"
    >
      <div className="flex min-h-12 shrink-0 items-center gap-2 border-b border-line py-2 pr-2 pl-3">
        <AiAvatar size={24} working={t.busy === "ask"} />
        <span className="ml-0.5 text-[14px] font-medium text-ink">Tia</span>
        <span className="min-w-0 flex-1 text-[13px] break-words text-muted">
          {title}
        </span>
        <IconButton label="New chat" onClick={t.fresh}>
          <Plus size={14} />
        </IconButton>
        <IconButton label="Close" onClick={() => h.setOpen(false)}>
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
