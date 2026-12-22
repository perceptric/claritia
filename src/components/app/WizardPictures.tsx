"use client";

// What a setup page shows beside its question (Wizard.tsx's `stage`): the thing being made, drawn from the answers so
// far, so typing a domain puts it in an email's From line. Parts still to come are gray bars. Pictures only: hidden from
// screen readers, never clickable, and nothing in them is made up (docs/brand.md, Setup pages). Whatever is theirs (an
// email, a page, a key) wears the team's own logo and company name (BrandLook.tsx).

import { Check, Clock, Key, Lock, Mail, User } from "../Icons";
import { Mark } from "../Logo";
import { BrandHead, BrandTile, useBrandLook } from "./BrandLook";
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

/** Whose this is: a small line with their logo and name on top of a card or list. */
function Whose() {
  const look = useBrandLook();
  if (!look.name) return null;
  return (
    <span className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-body">
      <BrandTile look={look} size={22} />
      <span className={words}>{look.name}</span>
    </span>
  );
}

/** An open email from them. `from` null while it's on its way; `blank`: an example address, until they type one. */
export function MailPicture({ name, from, blank = false, state, to = "you", subject, ours = false, children }: { name?: string; from: string | null; blank?: boolean; state?: "waiting" | "ready"; to?: string; subject?: string; /** From Claritia, not from them. */ ours?: boolean; children?: React.ReactNode }) {
  const look = useBrandLook();
  const who = ours ? "Claritia" : (name?.trim() || look.name);
  return (
    <Window>
      <div className="flex flex-col gap-7 p-8">
        {subject ? <p className={`${words} max-w-[320px] text-[20px] leading-7 font-medium tracking-[-0.02em] text-ink`}>{subject}</p> : <Bar w="240px" h={16} dark />}
        <div className="flex min-w-0 items-start gap-3.5">
          {ours ? <Mark size={44} /> : <BrandTile look={{ ...look, name: who }} round />}
          <div className="flex max-w-[330px] min-w-0 flex-col gap-0.5">
            {who ? <span className={`${words} text-[15px] font-medium text-ink`}>{who}</span> : <Bar w="120px" />}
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
        {children ?? (
          <div className="flex max-w-[420px] flex-col gap-3">
            {ours ? null : <span className="mb-1.5 flex border-t border-line pt-6"><BrandHead look={look} /></span>}
            <span className="mb-3 block h-36 rounded-xl bg-paper-deep" />
            {["92%", "100%", "84%", "58%"].map((w) => (
              <Bar key={w} w={w} />
            ))}
            <span className="my-3 block h-10 w-32 rounded-md bg-ink" />
            {["97%", "88%", "40%"].map((w) => (
              <Bar key={w} w={w} />
            ))}
          </div>
        )}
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
  const look = useBrandLook();
  const who = name || look.name;
  return (
    <Window>
      <div className="flex min-w-0 items-start gap-3.5 rounded-tl-2xl border-b border-line px-7 py-6">
        <BrandTile look={{ ...look, name: who }} round />
        <div className="flex max-w-[330px] min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-baseline gap-3">
            <span className={`${words} flex-1 text-[15px] font-semibold text-ink`}>{who || <Bar w="110px" dark />}</span>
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

/** The made-up site in an example address: "yoursite.com" in "yoursite.com" and "go.yourcompany.com". */
const EXAMPLE_SITE = /your[a-z]+\.com/;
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
export function BrowserPicture({ url, blank = false, title, icon, live = false, shows = "page", head }: { url: string; blank?: boolean; title?: string; icon?: React.ReactNode; live?: boolean; shows?: BrowserShows; /** Top of the page, when the site is another company's or was just read. */ head?: React.ReactNode }) {
  const look = useBrandLook();
  // Until they type an address, the example is on their own site.
  const shown = blank && look.site ? url.replace(EXAMPLE_SITE, look.site) : url;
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
          <span className={`${words} flex-1 ${blank ? "text-faint" : "text-ink"}`}>{shown}</span>
          {live ? <span className="anim-pop size-2 shrink-0 rounded-full bg-signal" /> : null}
        </span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col p-8">
        <div className="mb-9 flex max-w-[400px] min-w-0 items-center gap-6">
          <span className="min-w-0 flex-1">{head ?? <BrandHead look={look} />}</span>
          <span className="flex shrink-0 gap-3.5">
            <Bar w="36px" />
            <Bar w="36px" />
          </span>
        </div>
        {shows === "form" ? (
          <div className="mt-1 w-[300px] max-w-full">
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
  const look = useBrandLook();
  return (
    <Middle>
      <div className="flex aspect-[1.586] flex-col justify-between gap-6 rounded-2xl bg-brand p-6 text-on-brand shadow-hover">
        <span className="flex items-start justify-between gap-3">
          <Key size={26} />
          <span className="flex min-w-0 items-center gap-2.5 text-right text-[14px] font-medium">
            <span className={words}>{look.name}</span>
            {look.logo && !look.logo.wide ? <BrandTile look={look} size={32} /> : null}
          </span>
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
  const look = useBrandLook();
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
      <div className={`${CARD} flex min-w-0 items-center gap-4 p-5`}>
        <BrandTile look={look} size={44} />
        <span className="flex min-w-0 flex-col">
          <span className={`${words} text-[17px] font-medium tracking-[-0.01em] text-ink`}>{name || look.name}</span>
          <span className={`${words} text-[14px] ${host ? "text-body" : "text-faint"}`}>{host || look.site || "yourapp.com"}</span>
        </span>
      </div>
    </Middle>
  );
}

/** Someone in the audience. An empty value draws a bar; `strong` is the part being made. */
export function PersonPicture({ name, lines }: { name: string; lines: { label: string; value: string; strong?: boolean }[] }) {
  return (
    <Middle>
      <div className={`${CARD} flex flex-col gap-5 p-6`}>
        <Whose />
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
  const look = useBrandLook();
  // Their own team: the company is the title.
  const team = !!look.name && title === look.name;
  return (
    <Window>
      <div className="px-7 pt-7 pb-5">{team ? <BrandHead look={look} size={36} /> : <Whose />}</div>
      <div className={`flex max-w-[400px] items-baseline gap-3 px-7 pb-5 ${team ? "hidden" : ""}`}>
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
export function FlowPicture({ start, subject }: { start: { icon: React.ReactNode; label: string | null } | null; subject?: string }) {
  const look = usePageLook();
  const brand = useBrandLook();
  const node = (icon: React.ReactNode, label: string | null, key: string, from = false) => (
    <span key={key} className={`${CARD} anim-rise-sm flex min-h-16 items-center gap-3.5 px-4.5 py-3.5`}>
      <HueTile hue={look?.hue ?? "gray"} size={36}>
        {icon}
      </HueTile>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        {label ? <span className={`${words} text-[15px] font-medium text-ink`}>{label}</span> : <Bar w="58%" h={10} dark />}
        {from && brand.name ? <span className={`${words} text-[13px] text-muted`}>From {brand.name}</span> : null}
      </span>
      {from && brand.name ? <BrandTile look={brand} size={32} /> : null}
    </span>
  );
  const line = <span className="mx-auto h-9 w-px bg-line-strong" />;
  return (
    <Middle>
      {start ? (
        <>
          {node(start.icon, start.label, start.label ?? "start")}
          {line}
        </>
      ) : null}
      {node(<Mail size={18} />, subject || "Send an email", "email", true)}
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

export type AppShown = { key: string; logo: React.ReactNode; name: string; line?: string };
const APPS_MAX = 4;

/** Them on one side, the apps they're connecting on the other. No app yet: an empty place for one. */
export function ConnectPicture({ apps, lines = [] }: { apps: AppShown[]; lines?: string[] }) {
  const look = useBrandLook();
  const top = apps.slice(0, APPS_MAX);
  const more = apps.length - top.length;
  return (
    <Middle>
      <div className={`${CARD} flex min-w-0 items-center gap-4 p-5`}>
        <BrandTile look={look} size={52} />
        <span className="flex min-w-0 flex-1 flex-col">
          {look.name ? <span className={`${words} text-[18px] font-medium tracking-[-0.02em] text-ink`}>{look.name}</span> : <Bar w="55%" h={12} dark />}
          {look.site ? <span className={`${words} text-[14px] text-muted`}>{look.site}</span> : null}
        </span>
      </div>
      <span className="mx-auto h-12 w-px bg-line-strong" />
      {top.length ? (
        <div className={`${CARD} flex min-w-0 flex-col divide-y divide-line px-5`}>
          {top.map((a) => (
            <span key={a.key} className="anim-rise-sm flex min-w-0 items-center gap-4 py-4">
              <span className="flex size-[52px] shrink-0 items-center justify-center">{a.logo}</span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className={`${words} text-[18px] font-medium tracking-[-0.02em] text-ink`}>{a.name}</span>
                {a.line ? <span className={`${words} text-[14px] text-muted`}>{a.line}</span> : null}
              </span>
            </span>
          ))}
          {lines.map((l) => (
            <span key={l} className={`${words} anim-rise-sm py-3 text-[14px] text-ink`}>{l}</span>
          ))}
          {more > 0 ? <span className="py-3 text-[14px] text-muted tabular-nums">and {more} more</span> : null}
        </div>
      ) : (
        <span className="flex h-[92px] items-center gap-4 rounded-2xl border border-dashed border-line-strong px-5">
          <span className="size-[52px] rounded-xl bg-line" />
          <Bar w="38%" h={12} dark />
        </span>
      )}
    </Middle>
  );
}

/** Something of theirs that's only a name so far (a folder, a view, a tag): their logo and name, then what they typed. */
export function NamePicture({ text = "", icon }: { text?: string; icon?: React.ReactNode }) {
  const page = usePageLook();
  return (
    <Middle>
      <div className={`${CARD} flex min-w-0 flex-col gap-6 p-6`}>
        <Whose />
        <span className="flex min-w-0 items-center gap-3.5">
          <HueTile hue={page?.hue ?? "gray"} size={44}>
            {icon ?? page?.icon}
          </HueTile>
          {text ? <span className={`${words} text-[20px] leading-7 font-medium tracking-[-0.02em] text-ink`}>{text}</span> : <Bar w="55%" h={14} dark />}
        </span>
        <span className="flex flex-col gap-3 border-t border-line pt-5">
          <Bar w="82%" />
          <Bar w="64%" />
          <Bar w="73%" />
        </span>
      </div>
    </Middle>
  );
}

/** Their finished email, as it goes out. */
export function HtmlPicture({ html, subject }: { html: string; subject?: string }) {
  return (
    <MailPicture from={null} subject={subject}>
      <iframe title="" tabIndex={-1} srcDoc={html} sandbox="" className="pointer-events-none -mx-8 h-[1400px] w-[640px] origin-top-left scale-[0.78] border-0 border-t border-line bg-white" />
    </MailPicture>
  );
}
