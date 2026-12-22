"use client";

// What a setup page shows beside its question (Wizard.tsx's `stage`): the thing being made, drawn from the answers so
// far, so typing a domain puts it in an email's From line. Parts still to come are gray bars. Pictures only: hidden from
// screen readers, never clickable, and nothing in them is made up (docs/brand.md, Setup pages).

import { Check, Clock, Key, Lock, Mail, User } from "../Icons";
import { Mark } from "../Logo";
import { Drawing, type DrawingKind } from "./Drawing";
import { HueTile, usePageLook } from "./Hue";

/** A gray bar for words not there yet. */
function Bar({ w, h = 8, dark = false }: { w: string; h?: number; dark?: boolean }) {
  return <span className={`block max-w-full rounded-full ${dark ? "bg-line-strong" : "bg-chip"}`} style={{ width: w, height: h }} />;
}
/** Answer text that eases in when it changes from empty. */
const words = "min-w-0 [overflow-wrap:anywhere]";

/** A window that runs off the stage's right and bottom edges, so it reads as part of something bigger. */
function Window({ children }: { children: React.ReactNode }) {
  return <div className="mt-[13%] ml-[11%] flex min-h-0 w-full min-w-[460px] flex-1 flex-col self-stretch rounded-tl-2xl bg-card shadow-hover">{children}</div>;
}
/** An object in the middle of the stage. */
function Middle({ children }: { children: React.ReactNode }) {
  return <div className="m-auto flex w-[min(360px,82%)] flex-col">{children}</div>;
}
const CARD = "rounded-2xl bg-card shadow-hover";

function Avatar({ of, size = 44 }: { of: string; size?: number }) {
  const letter = of.trim()[0]?.toUpperCase();
  return (
    <span className="flex shrink-0 items-center justify-center rounded-full bg-ink font-medium text-card" style={{ width: size, height: size, fontSize: size * 0.4 }}>
      {letter ?? <User size={size * 0.42} />}
    </span>
  );
}

/** An open email from them. `from` null while it's on its way; `blank`: an example address, until they type one. */
export function MailPicture({ name, from, blank = false, state, to = "you", subject }: { name?: string; from: string | null; blank?: boolean; state?: "waiting" | "ready"; to?: string; subject?: string }) {
  return (
    <Window>
      <div className="flex flex-col gap-7 p-8">
        {subject ? <p className={`${words} max-w-[320px] text-[20px] leading-7 font-medium tracking-[-0.02em] text-ink`}>{subject}</p> : <Bar w="240px" h={16} dark />}
        <div className="flex min-w-0 items-start gap-3.5">
          <Avatar of={name ?? ""} />
          <div className="flex max-w-[330px] min-w-0 flex-col gap-0.5">
            {name ? <span className={`${words} text-[15px] font-medium text-ink`}>{name}</span> : <Bar w="120px" />}
            {from ? <span className={`${words} text-[15px] transition-colors duration-[var(--duration-calm)] ${blank ? "text-faint" : "text-ink"}`}>{from}</span> : <Bar w="180px" />}
            <span className={`${words} text-[13px] text-muted`}>to {to}</span>
            {state ? (
              <span key={state} className={`anim-rise-sm mt-2 inline-flex h-7 items-center gap-1.5 self-start rounded-full px-3 text-[13px] font-medium ${state === "ready" ? "bg-signal-soft text-signal-text" : "bg-paper-deep text-body"}`}>
                {state === "ready" ? <Check size={14} /> : <Clock size={14} />}
                {state === "ready" ? "Verified" : "Waiting for DNS"}
              </span>
            ) : null}
          </div>
        </div>
        <div className="flex max-w-[420px] flex-col gap-3">
          <span className="mb-3 block h-44 rounded-xl bg-paper-deep" />
          {["92%", "100%", "84%", "58%"].map((w) => (
            <Bar key={w} w={w} />
          ))}
          <span className="my-3 block h-10 w-32 rounded-md bg-ink" />
          {["97%", "88%", "40%"].map((w) => (
            <Bar key={w} w={w} />
          ))}
        </div>
      </div>
    </Window>
  );
}

const QUIET_ROWS = [
  ["34%", "70%"],
  ["26%", "82%"],
  ["40%", "61%"],
  ["30%", "76%"],
  ["36%", "68%"],
];

/** Their email on top of an inbox. */
export function InboxPicture({ name, subject, preview, when }: { name: string; subject: string; preview: string; when: string }) {
  return (
    <Window>
      <div className="flex min-w-0 items-start gap-3.5 rounded-tl-2xl border-b border-line px-7 py-6">
        <Avatar of={name} />
        <div className="flex max-w-[330px] min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-baseline gap-3">
            <span className={`${words} flex-1 text-[15px] font-semibold text-ink`}>{name || <Bar w="110px" dark />}</span>
            <span className="shrink-0 text-[13px] text-muted tabular-nums">{when}</span>
          </span>
          {subject ? <span className={`${words} text-[15px] font-medium text-ink`}>{subject}</span> : <span className="py-1.5"><Bar w="70%" dark /></span>}
          {preview ? <span className={`${words} line-clamp-2 text-[14px] text-muted`}>{preview}</span> : <span className="py-1"><Bar w="92%" /></span>}
        </div>
      </div>
      {QUIET_ROWS.map(([a, b]) => (
        <div key={a} className="flex items-center gap-3.5 border-b border-line px-7 py-6">
          <span className="size-11 shrink-0 rounded-full bg-chip" />
          <div className="flex max-w-[330px] flex-1 flex-col gap-2.5">
            <Bar w={a} dark />
            <Bar w={b} />
          </div>
        </div>
      ))}
    </Window>
  );
}

type BrowserShows = "page" | "form" | "embed" | "post";
/** A form as a visitor sees it, in gray. */
function FormBars({ title }: { title?: string }) {
  return (
    <div className="flex w-full flex-col gap-3">
      {title ? <span className={`${words} text-[18px] leading-6 font-medium tracking-[-0.02em] text-ink`}>{title}</span> : <Bar w="60%" h={14} dark />}
      <span className="h-10 rounded-md bg-card shadow-input" />
      <span className="h-10 rounded-md bg-card shadow-input" />
      <span className="h-10 w-28 rounded-md bg-ink" />
    </div>
  );
}

/** Their page in a browser, at its address. `shows`: a page, a form on its own, or a form in a page. */
export function BrowserPicture({ url, blank = false, title, icon, live = false, shows = "page" }: { url: string; blank?: boolean; title?: string; icon?: React.ReactNode; live?: boolean; shows?: BrowserShows }) {
  return (
    <Window>
      <div className="flex items-center gap-3 border-b border-line px-5 py-3.5">
        <span className="flex gap-1.5">
          {[0, 1, 2].map((i) => (
            <span key={i} className="size-2.5 rounded-full bg-chip" />
          ))}
        </span>
        <span className="flex min-h-9 w-[330px] max-w-full min-w-0 items-center gap-2 rounded-lg bg-paper-deep px-3 py-1.5 text-[14px]">
          <span className="shrink-0 text-muted">{icon ?? <Lock size={13} />}</span>
          <span className={`${words} flex-1 ${blank ? "text-faint" : "text-ink"}`}>{url}</span>
          {live ? <span className="anim-pop size-2 shrink-0 rounded-full bg-signal" /> : null}
        </span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col p-8">
        {shows === "form" ? (
          <div className="mx-auto mt-6 w-[300px] max-w-full">
            <FormBars title={title} />
          </div>
        ) : (
          <div className="flex max-w-[400px] flex-col gap-3">
            {title && (shows === "page" || shows === "post") ? <p className={`${words} text-[26px] leading-8 font-medium tracking-[-0.025em] text-ink`}>{title}</p> : <Bar w="78%" h={20} dark />}
            <span className="mt-1.5 flex flex-col gap-3">
              <Bar w="100%" />
              <Bar w="72%" />
            </span>
            {shows === "embed" ? (
              <div className="anim-rise-sm mt-4 rounded-xl p-5 shadow-[0_0_0_2px_var(--color-ink)]">
                <FormBars title={title} />
              </div>
            ) : (
              <>
                {shows === "post" ? null : <span className="mt-2 block h-10 w-32 rounded-md bg-ink" />}
                <span className="mt-5 block h-40 rounded-xl bg-paper-deep" />
                <span className="mt-2 flex flex-col gap-3">
                  <Bar w="94%" />
                  <Bar w="100%" />
                  <Bar w="63%" />
                </span>
              </>
            )}
          </div>
        )}
      </div>
    </Window>
  );
}

/** The key as a card: its name, when it stops working and what it may do. */
export function KeyPicture({ name, lines }: { name: string; lines: string[] }) {
  return (
    <Middle>
      <div className="flex aspect-[1.586] flex-col justify-between gap-6 rounded-2xl bg-brand p-6 text-on-brand shadow-hover">
        <span className="flex items-start justify-between gap-3">
          <Key size={26} />
          <Mark size={26} />
        </span>
        <span className="flex min-w-0 flex-col gap-1">
          <span className={`${words} text-[20px] leading-7 font-medium tracking-[-0.02em] ${name ? "" : "opacity-45"}`}>{name || "New key"}</span>
          <span className="flex flex-wrap gap-x-4 text-[13px] opacity-70">
            {lines.map((l) => (
              <span key={l}>{l}</span>
            ))}
          </span>
        </span>
      </div>
    </Middle>
  );
}

/** Events on their way to one address. */
export function EventsPicture({ events, host, name }: { events: { label: string; group: string }[]; host: string; name: string }) {
  const top = events.slice(0, 4);
  const more = events.length - top.length;
  return (
    <Middle>
      <div className="flex flex-col gap-2">
        {top.map((e) => (
          <span key={`${e.group} ${e.label}`} className="anim-rise-sm flex min-h-11 items-center gap-3 rounded-xl bg-card px-4 py-2 text-[14px] text-ink shadow-rest">
            <span className="size-2 shrink-0 rounded-full bg-signal" />
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{e.label}</span>
            <span className="shrink-0 text-[13px] text-muted">{e.group}</span>
          </span>
        ))}
        {more > 0 ? <span className="px-4 text-[13px] text-muted tabular-nums">and {more} more</span> : null}
      </div>
      <span className="mx-auto my-3 h-10 w-px bg-line-strong" />
      <div className={`${CARD} flex min-w-0 flex-col gap-1 p-5`}>
        <span className={`${words} text-[17px] font-medium tracking-[-0.01em] ${host ? "text-ink" : "text-faint"}`}>{host || "yourapp.com"}</span>
        {name ? <span className={`${words} text-[14px] text-muted`}>{name}</span> : null}
      </div>
    </Middle>
  );
}

/** Someone in the audience. An empty value draws a bar; `strong` is the part being made. */
export function PersonPicture({ name, lines }: { name: string; lines: { label: string; value: string; strong?: boolean }[] }) {
  return (
    <Middle>
      <div className={`${CARD} flex flex-col gap-5 p-6`}>
        <span className="flex min-w-0 items-center gap-4">
          <Avatar of={name} size={56} />
          {name ? <span className={`${words} text-[20px] leading-7 font-medium tracking-[-0.02em] text-ink`}>{name}</span> : <Bar w="55%" h={14} dark />}
        </span>
        <dl className="flex flex-col">
          {lines.map((l, i) => (
            <div key={i} className={`flex min-h-11 items-center gap-4 border-t border-line py-2.5 text-[14px] ${l.strong ? "text-ink" : ""}`}>
              <dt className={`${words} w-24 shrink-0 ${l.strong ? "font-medium text-ink" : "text-muted"}`}>{l.label || <Bar w="60%" dark />}</dt>
              <dd className={`${words} flex-1 text-ink`}>{l.value || <Bar w={i % 2 ? "48%" : "72%"} />}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Middle>
  );
}

const PEOPLE_ROWS = ["52%", "64%", "44%", "58%", "49%", "61%"];
/** A list of people: the count, then who. Rows not there yet are bars. */
export function PeoplePicture({ title, count, rows }: { title: string; count?: string; rows: { name: string; line: string }[] }) {
  return (
    <Window>
      <div className="flex max-w-[400px] items-baseline gap-3 px-7 pt-7 pb-5">
        <span className={`${words} flex-1 text-[20px] leading-7 font-medium tracking-[-0.02em] text-ink`}>{title || <Bar w="50%" h={14} dark />}</span>
        {count ? <span className="shrink-0 text-[14px] text-muted tabular-nums">{count}</span> : null}
      </div>
      {PEOPLE_ROWS.map((w, i) => {
        const r = rows[i];
        return (
          <div key={w} className="flex items-center gap-3.5 border-t border-line px-7 py-4">
            {r ? <Avatar of={r.name || r.line} size={36} /> : <span className="size-9 shrink-0 rounded-full bg-chip" />}
            <div className="flex max-w-[330px] min-w-0 flex-1 flex-col">
              {r ? (
                <>
                  <span className={`${words} text-[14px] font-medium text-ink`}>{r.name || r.line}</span>
                  {r.name ? <span className={`${words} text-[13px] text-muted`}>{r.line}</span> : null}
                </>
              ) : (
                <span className="flex flex-col gap-2">
                  <Bar w={w} dark />
                  <Bar w="38%" />
                </span>
              )}
            </div>
          </div>
        );
      })}
    </Window>
  );
}

/** A workflow's first steps: what starts it, then an email. `start` null for an email sent once. */
export function FlowPicture({ start }: { start: { icon: React.ReactNode; label: string } | null }) {
  const look = usePageLook();
  const node = (icon: React.ReactNode, label: string, key: string) => (
    <span key={key} className={`${CARD} anim-rise-sm flex min-h-16 items-center gap-3.5 px-4.5 py-3.5`}>
      <HueTile hue={look?.hue ?? "gray"} size={36}>
        {icon}
      </HueTile>
      <span className={`${words} text-[15px] font-medium text-ink`}>{label}</span>
    </span>
  );
  const line = <span className="mx-auto h-9 w-px bg-line-strong" />;
  return (
    <Middle>
      {start ? (
        <>
          {node(start.icon, start.label, start.label)}
          {line}
        </>
      ) : null}
      {node(<Mail size={18} />, "Send an email", "email")}
      {start ? (
        <>
          {line}
          <span className="flex h-16 items-center justify-center rounded-2xl border border-dashed border-line-strong">
            <Bar w="34%" dark />
          </span>
        </>
      ) : null}
    </Middle>
  );
}

/** The section's own line drawing, for setups with nothing of their own to show yet. */
export function DrawnPicture({ kind, mini }: { kind: DrawingKind; mini?: DrawingKind }) {
  return (
    <span className="m-auto flex w-[min(380px,80%)] justify-center">
      <Drawing kind={kind} mini={mini} size={380} />
    </span>
  );
}
