"use client";

// One toast with one action (Undo, Block domain), bottom center: used by Workflows' home.

import { useCallback, useEffect, useRef, useState } from "react";
import { roomNow } from "./sheetDock";

type ToastState = { id: number; up?: number; text: string; action?: { label: string; run: () => void } };

/** How long a toast stays. */
const SHOWN_MS = 10_000;

/** One toast at a time, bottom center, gone after 10 seconds. Read out to screen readers. */
export function useToast() {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hide = useCallback(() => setToast(null), []);
  const show = useCallback((text: string, action?: ToastState["action"]) => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ id: Date.now(), up: roomNow(), text, action });
    timer.current = setTimeout(() => setToast(null), SHOWN_MS);
  }, []);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const node = (
    <div aria-live="polite" style={{ bottom: toast?.up }} className="pointer-events-none fixed inset-x-0 bottom-5 z-[90] flex justify-center px-4">
      {toast ? (
        <div key={toast.id} role="status" className="anim-rise-sm pointer-events-auto flex max-w-full items-center gap-3 rounded-full bg-ink py-1.5 pr-1.5 pl-4 text-[13px] text-paper shadow-float">
          <span className="truncate">{toast.text}</span>
          {toast.action ? (
            <button
              type="button"
              onClick={() => {
                toast.action!.run();
                hide();
              }}
              className="press h-7 shrink-0 rounded-full bg-paper px-3 text-[13px] font-medium text-ink hover:opacity-85"
            >
              {toast.action.label}
            </button>
          ) : (
            <span className="w-1.5" />
          )}
        </div>
      ) : null}
    </div>
  );
  return { show, hide, node };
}
