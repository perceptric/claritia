"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "./ui";
import { Wizard } from "./Wizard";

// The app's one-answer questions, each a page of its own in the setup wizard's format (Wizard.tsx), in place of the
// browser's prompt, confirm and alert boxes. Call askText, askConfirm or tell from anywhere; <DialogHost /> (mounted once) shows them.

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

/** Answers a question as if it was left. */
const leave = (r: Request) => {
  if (r.kind === "confirm") r.resolve(false);
  else if (r.kind === "tell") r.resolve();
  else r.resolve(null);
};
const isText = (r: Request | undefined | null): r is Extract<Request, { kind: "text" | "lines" }> => r?.kind === "text" || r?.kind === "lines";
const FORM = "ask-form";

export function DialogHost() {
  const [req, setReq] = useState<{ r: Request; n: number } | null>(null);
  const [text, setText] = useState("");
  const now = useRef<Request | null>(null);
  const count = useRef(0);

  const put = (r: Request | null) => {
    now.current = r;
    setReq(r ? { r, n: ++count.current } : null);
    if (isText(r)) setText(r.initial);
  };
  useEffect(() => {
    show = (r) => {
      // A second question takes the place of the first, which counts as left.
      if (now.current) leave(now.current);
      put(r);
    };
    const waiting = queue.shift();
    if (waiting) show(waiting);
    return () => {
      show = null;
    };
  }, []);

  if (!req) return null;
  const { r } = req;
  const finish = (yes: boolean) => {
    const answer = text.trim();
    // The page is back, with the cursor where it was, before what asked goes on.
    flushSync(() => put(queue.shift() ?? null));
    if (!yes) return leave(r);
    if (r.kind === "confirm") r.resolve(true);
    else if (r.kind === "tell") r.resolve();
    else r.resolve(answer || null);
  };
  const box = "w-full rounded-lg bg-card px-3.5 text-[14px] text-ink shadow-input outline-none placeholder:text-faint focus:shadow-input-hover";
  return (
    <Wizard
      key={req.n}
      over
      title={r.title}
      sub={"body" in r ? r.body : undefined}
      onClose={() => finish(false)}
      footer={
        <>
          {isText(r) ? (
            <Button type="submit" form={FORM} disabled={!text.trim()}>
              {r.ok}
            </Button>
          ) : (
            <Button autoFocus onClick={() => finish(true)} className={r.kind === "confirm" && r.danger ? "!bg-rose" : ""}>
              {r.kind === "tell" ? "OK" : r.ok}
            </Button>
          )}
          {r.kind === "confirm" ? (
            <Button variant="ghost" onClick={() => finish(false)}>
              {r.cancel ?? "Cancel"}
            </Button>
          ) : null}
        </>
      }
    >
      {isText(r) ? (
        <form
          id={FORM}
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) finish(true);
          }}
        >
          {r.kind === "lines" ? <textarea autoFocus aria-label={r.title} value={text} onChange={(e) => setText(e.target.value)} placeholder={r.placeholder} rows={5} className={`${box} resize-y py-3 leading-relaxed`} /> : <input autoFocus aria-label={r.title} value={text} onChange={(e) => setText(e.target.value)} placeholder={r.placeholder} maxLength={120} className={`${box} h-12`} />}
        </form>
      ) : null}
    </Wizard>
  );
}
