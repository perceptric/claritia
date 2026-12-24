"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { BoxIcon } from "./fieldIcons";
import { Button } from "./ui";
import { BrowserPicture, EventsPicture, MailPicture, NamePicture, PeoplePicture } from "./WizardPictures";
import { Popup, StripIcon, StripPicture } from "./Popup";
import { actionGlyph } from "./actionIcons";
import { Bell } from "../Icons";
import { typedHost } from "@/lib/pages/siteWords";
import { useBrandLook } from "./BrandLook";

// The app's one-answer questions, each a pop-up (Popup.tsx), in place of the browser's prompt, confirm and alert boxes.
// Call askText, askConfirm or tell from anywhere; <DialogHost /> (mounted once) shows them.

/** What's being made, drawn beside the question from what's typed. Without one, it's a name. */
export type AskPicture = "list" | "team" | "people" | "email" | "page" | "form" | "link" | "address" | "name";

type Request =
  | { kind: "text"; title: string; body?: string; picture: AskPicture; initial: string; placeholder?: string; ok: string; danger: boolean; resolve: (v: string | null) => void }
  | { kind: "lines"; title: string; picture: AskPicture; initial: string; placeholder?: string; ok: string; resolve: (v: string | null) => void }
  | { kind: "confirm"; title: string; body?: string; ok: string; cancel?: string; danger: boolean; resolve: (v: boolean) => void }
  | { kind: "tell"; title: string; body?: string; resolve: () => void };

let show: ((r: Request) => void) | null = null;
const queue: Request[] = [];
const send = (r: Request) => (show ? show(r) : queue.push(r));

export const askText = (title: string, opts: { body?: string; initial?: string; placeholder?: string; ok?: string; picture?: AskPicture; danger?: boolean } = {}) =>
  new Promise<string | null>((resolve) => send({ kind: "text", title, body: opts.body, picture: opts.picture ?? "name", initial: opts.initial ?? "", placeholder: opts.placeholder, ok: opts.ok ?? "Save", danger: opts.danger ?? false, resolve }));

/** Several lines of text, like a list of options. */
export const askLines = (title: string, opts: { initial?: string; placeholder?: string; ok?: string; picture?: AskPicture } = {}) =>
  new Promise<string | null>((resolve) => send({ kind: "lines", title, picture: opts.picture ?? "name", initial: opts.initial ?? "", placeholder: opts.placeholder, ok: opts.ok ?? "Save", resolve }));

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
// Splits a pasted list. Matches the ", " in "ana@x.com, ben@x.com" and a new line.
// https://regex101.com/?regex=%5B%5Cs%2C%3B%5D%2B&testString=ana%40x.com%2C%20ben%40x.com
const BETWEEN = /[\s,;]+/;

/** The field an ask is for, where its title alone doesn't say: "Invite a teammate" wants an email address. */
const ASKS: Partial<Record<AskPicture, string>> = { team: "Email", people: "Contacts", link: "Link", address: "Address", email: "Email", page: "Page", form: "Form" };

function Picture({ kind, text }: { kind: AskPicture; text: string }) {
  const look = useBrandLook();
  const typed = text.trim();
  const people = () => typed.split(BETWEEN).filter((x) => x.includes("@")).map((x) => ({ name: "", line: x }));
  if (kind === "list") return <PeoplePicture title={typed} rows={[]} />;
  if (kind === "team") return <PeoplePicture title={look.name} rows={people()} />;
  if (kind === "people") return <PeoplePicture title="" rows={people()} />;
  if (kind === "email") return <MailPicture from={null} subject={typed.split("\n")[0]} />;
  if (kind === "page") return <BrowserPicture url="yoursite.com" blank title={typed} />;
  if (kind === "form") return <BrowserPicture url="yoursite.com" blank shows="form" />;
  if (kind === "link") return <BrowserPicture url={typed || "yoursite.com"} blank={!typed} />;
  if (kind === "address") return <EventsPicture events={[]} host={typedHost(typed)} name="" />;
  return <NamePicture text={typed} />;
}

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
  const danger = "danger" in r && r.danger;
  const red = danger ? "!bg-rose !shadow-none" : "";
  const cancel = (r.kind === "confirm" && r.cancel) || "Cancel";
  const box = "w-full rounded-md bg-card pr-3.5 pl-10 text-[14px] text-ink shadow-input outline-none placeholder:text-faint focus:shadow-input-hover";
  return (
    <Popup
      key={req.n}
      title={r.title}
      body={"body" in r ? r.body : undefined}
      danger={danger}
      wide={r.kind === "lines"}
      keep={isText(r) && text !== r.initial}
      art={
        isText(r) && !danger ? (
          <StripPicture>
            <Picture kind={r.picture} text={text} />
          </StripPicture>
        ) : (
          <StripIcon danger={danger}>{(r.kind === "tell" ? null : actionGlyph(r.ok, 24)) ?? <Bell size={24} />}</StripIcon>
        )
      }
      onClose={() => finish(false)}
      footer={
        <>
          {r.kind === "tell" ? null : (
            <Button variant="ghost" onClick={() => finish(false)}>
              {cancel}
            </Button>
          )}
          {isText(r) ? (
            <Button type="submit" form={FORM} disabled={!text.trim()} className={red}>
              {r.ok}
            </Button>
          ) : (
            <Button autoFocus onClick={() => finish(true)} className={red}>
              {r.kind === "tell" ? "OK" : r.ok}
            </Button>
          )}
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
          <BoxIcon label={ASKS[r.picture] ?? r.title} tall={r.kind === "lines"}>
            {r.kind === "lines" ? <textarea autoFocus aria-label={r.title} value={text} onChange={(e) => setText(e.target.value)} placeholder={r.placeholder} rows={5} className={`${box} resize-y py-3 leading-relaxed`} /> : <input autoFocus aria-label={r.title} value={text} onChange={(e) => setText(e.target.value)} placeholder={r.placeholder} maxLength={120} className={`${box} h-11`} />}
          </BoxIcon>
        </form>
      ) : null}
    </Popup>
  );
}
