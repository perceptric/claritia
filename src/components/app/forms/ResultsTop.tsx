"use client";

// The top of a form's Results (docs/forms-guided.md): one sentence that says how the form is doing, then Where people
// leave (each page with how many went on and how many left, and what to try on the worst one), Where answers come from
// (press one to see only those answers) and Time to finish. One call: form_results_summary (214), made by Submissions.

import { useMemo } from "react";
import type { Hue } from "@/lib/nav";
import { isChannel, type Channel } from "@/lib/share/channels";
import { channelRows, count, durationText, leaveRows, leaveTip, resultHeadline, resultLine, stopRows, tiaWhy, worstPage, type LeaveRow, type Summary } from "@/lib/forms/overviewWords";
import { AiMark } from "../Ai";
import { Meter } from "../Chart";
import { ASK_TIA_EVENT } from "../AgentBar";
import { HueTile } from "../Hue";
import { Button } from "../ui";
import { Ic } from "./ic";
import { CARD } from "./parts";
import { Tip } from "./tips";

const TITLE = "m-0 text-[16px] font-bold tracking-[-0.018em] text-ink";

export type PageAsks = { name: string; asks: number };

/**
 * A Form Studio page's pages, in order: each one's name (its heading, else its first question's label) and how many
 * questions it asks. Its body holds one step, so the database knows only the first page's name. None for a page
 * without steps.
 */
export function studioPages(html: string): PageAsks[] {
  if (!html || typeof DOMParser === "undefined") return [];
  const doc = new DOMParser().parseFromString(html, "text/html");
  const steps = [...doc.querySelectorAll("[data-cl-step]:not([data-cl-field])")].filter((s) => !s.closest("[data-cl-thanks]"));
  return steps.map((s) => {
    const own = [...s.querySelectorAll<HTMLInputElement>("input[name]:not([type=hidden]),select[name],textarea[name]")].map((x) => x.name);
    const blocks = [...s.querySelectorAll("[data-cl-field][data-cl-name]:not([data-cl-field=hidden])")].map((x) => x.getAttribute("data-cl-name"));
    return {
      name: (s.getAttribute("data-cl-page") ?? s.querySelector("h1, h2, h3, .heading")?.textContent ?? s.querySelector("label, [data-cl-label]")?.textContent ?? "").trim(),
      asks: new Set([...own, ...blocks]).size,
    };
  });
}

/** Each way in, as an icon on its color: the same ones Share wears. */
const SOURCES: Partial<Record<Channel, [string, Hue]>> = { link: ["link", "lilac"], qr: ["qr", "orange"], email: ["mail", "pink"], personal: ["user", "lilac"], popup: ["popup", "amber"], slider: ["popup", "amber"], popover: ["popup", "amber"], sidetab: ["popup", "amber"] };
export const sourceLook = (c: string): [string, Hue] => (isChannel(c) ? (SOURCES[c] ?? ["globe", "sky"]) : ["globe", "gray"]);

type Props = {
  sum: Summary;
  name: string;
  html: string;
  channel: Channel | null;
  onChannel: (c: Channel | null) => void;
  /** Open a page in Build, for a form made in the Studio. */
  onOpenPage?: (page: number) => void;
  /** The range picker. */
  range: React.ReactNode;
};

export function ResultsTop({ sum, name, html, channel, onChannel, onOpenPage, range }: Props) {
  const pages = useMemo(() => studioPages(html), [html]);
  const r = useMemo(() => (pages.length > sum.pages.length ? { ...sum, pages: pages.map((p) => p.name) } : sum), [sum, pages]);
  const time = durationText(r.median_ms);
  const seen = r.views > 0 || r.starts > 0 || r.fills > 0;
  return (
    <div data-results-top="" className="flex min-w-0 flex-col gap-4 px-4 pt-5 pb-5 sm:px-6">
      <div className="flex min-w-0 flex-wrap items-start gap-x-6 gap-y-3">
        <div className="min-w-0 flex-[1_1_320px]">
          <h2 data-results-headline="" className="m-0 text-[22px] leading-[1.25] font-bold tracking-[-0.025em] text-ink">
            {resultHeadline(r)}
          </h2>
          <p className="m-0 mt-1 text-[13px] text-muted">{resultLine(r)}</p>
        </div>
        {range}
      </div>
      {seen ? (
        <div className="flex min-w-0 flex-wrap items-start gap-4">
          <LeaveCard r={r} name={name} asks={pages.map((p) => p.asks)} onOpenPage={onOpenPage} />
          {r.channels.length || time ? (
            <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-4">
              {r.channels.length ? <SourceCard r={r} channel={channel} onChannel={onChannel} /> : null}
              {time ? <TimeCard time={time} /> : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

const ROW_LOOK: Record<LeaveRow["kind"], [string, Hue]> = { open: ["eye", "gray"], page: ["form", "gray"], sent: ["check", "sage"] };

/** Where people leave: a row a page, read top to bottom, each bar the people who got that far. */
function LeaveCard({ r, name, asks, onOpenPage }: { r: Summary; name: string; asks: number[]; onOpenPage?: (page: number) => void }) {
  const rows = leaveRows(r);
  const top = Math.max(...rows.map((x) => x.n), 1);
  const worst = worstPage(rows);
  const named = rows.filter((x) => x.kind === "page").length > 1;
  const under = (x: LeaveRow) => (x.kind === "open" ? "Saw the first page" : x.kind === "sent" ? "Reached the thank-you page" : named ? `Page ${(x.page ?? 0) + 1}` : "Answered a question");
  const ask = () => window.dispatchEvent(new CustomEvent(ASK_TIA_EVENT, { detail: { text: tiaWhy(name, r.days, stopRows(r)) } }));
  return (
    <section aria-label="Where people leave" data-results-card="stop" className={`${CARD} min-w-0 flex-[2_1_440px] px-[18px] py-4`}>
      <div className="flex min-h-7 flex-wrap items-center gap-2">
        <h3 className={`${TITLE} flex-1`}>Where people leave</h3>
        {r.views ? (
          <Button variant="plain" size="sm" onClick={ask}>
            <AiMark size={13} />
            Ask Tia why
          </Button>
        ) : null}
      </div>
      <Tip>Read it top to bottom. Each bar is the people who got that far.</Tip>
      <div aria-hidden="true" className="mt-2 mb-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
        <span className="inline-flex items-center gap-[7px]">
          <i className="size-[10px] rounded-[3px] bg-data" />
          Went on
        </span>
        <span className="inline-flex items-center gap-[7px]">
          <i className="size-[10px] rounded-[3px] bg-danger/45" />
          Left here
        </span>
      </div>
      {rows.map((x) => {
        const [icon, hue] = ROW_LOOK[x.kind];
        return (
          <div key={`${x.kind}${x.page}`} data-stop-row={x.label} className="grid min-w-0 grid-cols-[28px_minmax(96px,190px)_minmax(60px,1fr)_64px] items-center gap-3 border-t border-line-light py-2 first-of-type:border-t-0 max-[600px]:grid-cols-[28px_minmax(0,1fr)_64px]">
            <HueTile hue={x === worst ? "rose" : hue} size={28}>
              <Ic n={icon} />
            </HueTile>
            <span className="min-w-0">
              <b className="block text-[13px] font-medium break-words text-ink">{x.label}</b>
              <span className="block text-[12px] text-muted">{under(x)}</span>
            </span>
            <span className="max-[600px]:col-span-2 max-[600px]:col-start-2 max-[600px]:row-start-2">
              <Meter value={x.n - x.left} rest={x.left} max={top} size="lg" label={`${x.label}: ${count(x.n - x.left)} of ${count(x.n)} went on`} />
            </span>
            <span className="text-right text-[13px] text-ink tabular-nums">
              {count(x.n)}
              <span className={`block text-[12px] ${x.left ? "text-rose" : "text-muted"}`}>{x.kind === "sent" ? "finished" : x.left ? `${count(x.left)} left` : "all went on"}</span>
            </span>
          </div>
        );
      })}
      {worst ? (
        <div data-results-tip="" className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md bg-paper px-3 py-2.5 text-[13px] text-body">
          <span className="text-ink">
            <Ic n="bulb" s={16} />
          </span>
          <p className="m-0 min-w-0 flex-[1_1_220px] leading-[1.5]">
            <b className="font-semibold text-ink">{named ? `${worst.label} loses the most people once they've started.` : `${count(worst.left)} started and didn't send it.`}</b> {leaveTip(asks[worst.page ?? 0] ?? 0)}
          </p>
          {onOpenPage ? (
            <Button variant="ghost" size="sm" onClick={() => onOpenPage(worst.page ?? 0)}>
              <Ic n="build" />
              {named ? `Open ${worst.label}` : "Open the form"}
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/** Where answers come from: each way in with its answers. A press shows only those below, a second press all of them. */
function SourceCard({ r, channel, onChannel }: { r: Summary; channel: Channel | null; onChannel: (c: Channel | null) => void }) {
  const rows = channelRows(r);
  return (
    <section aria-label="Where answers come from" data-results-card="channels" className={`${CARD} min-w-0 px-[18px] py-4`}>
      <h3 className={TITLE}>Where answers come from</h3>
      <Tip>Press one to see only those answers below. Put more effort into the top one.</Tip>
      <div className="mt-2 flex flex-col gap-[2px]">
        {rows.map((c) => {
          const [icon, hue] = sourceLook(c.channel);
          const row = (
            <>
              <HueTile hue={hue} size={24}>
                <Ic n={icon} />
              </HueTile>
              <span className="min-w-0 flex-1 break-words">{c.label}</span>
              <span className="text-[12px] text-muted tabular-nums">{c.share}</span>
              <b className="min-w-6 text-right font-semibold text-ink tabular-nums">{count(c.fills)}</b>
            </>
          );
          const look = "-mx-2 flex min-h-10 min-w-0 items-center gap-3 rounded-md px-2 text-left text-[13px] text-ink";
          if (!isChannel(c.channel))
            return (
              <div key={c.channel} className={look}>
                {row}
              </div>
            );
          const way: Channel = c.channel;
          return (
            <button key={way} type="button" data-source={way} aria-pressed={channel === way} onClick={() => onChannel(channel === way ? null : way)} className={`press ${look} transition-colors duration-[120ms] ${channel === way ? "bg-paper-deep" : "hover:bg-hover"}`}>
              {row}
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** Time to finish: how long half of people take. */
function TimeCard({ time }: { time: string }) {
  return (
    <section aria-label="Time to finish" data-results-card="time" className={`${CARD} min-w-0 px-[18px] py-4`}>
      <h3 className={TITLE}>Time to finish</h3>
      <Tip>From the first answer to pressing send. Over five minutes usually means the form asks too much.</Tip>
      <div className="mt-2 flex min-h-10 items-center gap-3 text-[13px] text-ink">
        <HueTile hue="teal" size={24}>
          <Ic n="clock" />
        </HueTile>
        <span className="min-w-0 flex-1">Half of people finish within</span>
        <b className="font-semibold tabular-nums">{time}</b>
      </div>
    </section>
  );
}
