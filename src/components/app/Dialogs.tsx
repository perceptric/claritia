"use client";

import { useEffect, useState } from "react";
import { Button } from "./ui";

// The app's own pop-up questions, in place of the browser's prompt, confirm and alert boxes.
// Call askText, askConfirm or tell from anywhere; <DialogHost /> (mounted once) shows them.

type Request =
  | { kind: "text"; title: string; body?: string; initial: string; placeholder?: string; ok: string; resolve: (v: string | null) => void }
  | { kind: "lines"; title: string; initial: string; placeholder?: string; ok: string; resolve: (v: string | null) => void }
  | { kind: "confirm"; title: string; body?: string; ok: string; cancel?: string; danger: boolean; resolve: (v: boolean) => void }
  | { kind: "tell"; title: string; body?: string; resolve: () => void };

let show: ((r: Request) => void) | null = null;
const queue: Request[] = [];
const send = (r: Request) => (show ? show(r) : queue.push(r));

export const askText = (title: string, opts: { body?: string; initial?: string; placeholder?: string; ok?: string } = {}) =>
  new Promise<string | null>((resolve) => send({ kind: "text", title, body: opts.body, initial: opts.initial ?? "", placeholder: opts.placeholder, ok: opts.ok ?? "Save", resolve }));

/** Several lines of text, like a list of options. */
export const askLines = (title: string, opts: { initial?: string; placeholder?: string; ok?: string } = {}) =>
  new Promise<string | null>((resolve) => send({ kind: "lines", title, initial: opts.initial ?? "", placeholder: opts.placeholder, ok: opts.ok ?? "Save", resolve }));

export const askConfirm = (title: string, opts: { body?: string; ok?: string; cancel?: string; danger?: boolean } = {}) =>
  new Promise<boolean>((resolve) => send({ kind: "confirm", title, body: opts.body, ok: opts.ok ?? "Continue", cancel: opts.cancel, danger: opts.danger ?? false, resolve }));

export const tell = (title: string, body?: string) => new Promise<void>((resolve) => send({ kind: "tell", title, body, resolve }));

export function DialogHost() {
  const [req, setReq] = useState<Request | null>(null);
  const [text, setText] = useState("");

  useEffect(() => {
    show = (r) => {
      setReq(r);
      if (r.kind === "text" || r.kind === "lines") setText(r.initial);
    };
    const waiting = queue.shift();
    if (waiting) show(waiting);
    return () => {
      show = null;
    };
  }, []);

  if (!req) return null;
  const finish = (answer: boolean) => {
    if (req.kind === "text" || req.kind === "lines") req.resolve(answer && text.trim() ? text.trim() : null);
    else if (req.kind === "confirm") req.resolve(answer);
    else req.resolve();
    const next = queue.shift() ?? null;
    setReq(next);
    if (next?.kind === "text" || next?.kind === "lines") setText(next.initial);
  };

  return (
    <div
      className="anim-fade fixed inset-0 z-[90] flex items-start justify-center bg-scrim px-4 pt-[15vh]"
      onMouseDown={() => finish(false)}
      onKeyDown={(e) => e.key === "Escape" && finish(false)}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label={req.title}
        className="anim-rise-sm w-full max-w-md overflow-hidden rounded-2xl bg-card shadow-float"
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          finish(true);
        }}
      >
        <div className="space-y-3 p-6">
          <h2 className="font-semibold tracking-[-0.02em] text-[20px] leading-tight">{req.title}</h2>
          {"body" in req && req.body ? <p className="max-h-64 overflow-auto text-[13px] leading-relaxed whitespace-pre-line text-muted">{req.body}</p> : null}
          {req.kind === "lines" ? (
            <textarea
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={req.placeholder}
              rows={4}
              className="w-full resize-y rounded-md bg-card shadow-input px-3 py-2.5 text-[13.5px] leading-relaxed outline-none placeholder:text-faint"
            />
          ) : null}
          {req.kind === "text" ? (
            <input
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={req.placeholder}
              maxLength={120}
              className="h-10 w-full rounded-md bg-card shadow-input px-3 text-[13.5px] outline-none"
            />
          ) : null}
        </div>
        <div className="flex justify-end gap-2 px-6 pb-5">
          {req.kind !== "tell" ? (
            <Button type="button" variant="plain" onClick={() => finish(false)}>
              {req.kind === "confirm" && req.cancel ? req.cancel : "Cancel"}
            </Button>
          ) : null}
          <Button
            type="submit"
            autoFocus={req.kind !== "text"}
            disabled={(req.kind === "text" || req.kind === "lines") && !text.trim()}
            className={req.kind === "confirm" && req.danger ? "!bg-rose" : ""}
          >
            {req.kind === "tell" ? "OK" : req.ok}
          </Button>
        </div>
      </form>
    </div>
  );
}
