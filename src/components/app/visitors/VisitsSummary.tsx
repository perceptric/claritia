"use client";

// The pictures over the visits table (docs/visitors-plan.md, Part 9): visits by day, the countries as flags and the
// sources with their logos. A click on a country or a source keeps only its visits; another click brings all back.

import { countryName } from "@/lib/visitors/story";
import type { Count, Day } from "@/lib/visitors/summary";
import { CountryFlag } from "../CountryFlag";
import { Tip } from "../Tip";

/** The busiest day's bar, in px. Bars are whole pixels, so they all stand on one line. */
const TALL = 76;
/** The shortest bar for a day with a visit, so one visit still shows beside a busy day. */
const LEAST = 6;
/** A day with no visits: its place, so the days stay easy to count. */
const EMPTY = 3;
const dayWords = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
const visitWords = (n: number) => (n === 1 ? "1 visit" : `${n.toLocaleString("en-US")} visits`);

function Days({ days }: { days: Day[] }) {
  const most = Math.max(1, ...days.map((d) => d.n));
  const total = days.reduce((n, d) => n + d.n, 0);
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div role="img" aria-label={`${visitWords(total)} in the last ${days.length} days`} className="group/days flex h-[76px] min-w-0 items-stretch">
        {days.map((d) => (
          <Tip key={d.key} text={`${dayWords(d.date)}: ${visitWords(d.n)}`} className="group flex min-w-0 flex-1 items-end justify-center px-px">
            <span
              className={`w-full max-w-[22px] rounded-t-[4px] ${d.n ? "anim-grow bg-data transition-opacity duration-[var(--duration-quick)] group-hover/days:opacity-40 group-hover:opacity-100!" : "bg-data-soft"}`}
              style={{ height: d.n ? Math.max(LEAST, Math.round((d.n / most) * TALL)) : EMPTY }}
            />
          </Tip>
        ))}
      </div>
      <div className="flex justify-between text-[12px] text-muted tabular-nums">
        <span>{days[0] ? dayWords(days[0].date) : ""}</span>
        <span>Today</span>
      </div>
    </div>
  );
}

/** What to keep, as chips: its flag or logo and how many visits. */
function Chips({ rows, picked, onPick, mark, name }: { rows: Count[]; picked: string; onPick: (key: string) => void; mark: (key: string) => React.ReactNode; name: (key: string) => string }) {
  return (
    <ul className="flex min-w-0 flex-wrap gap-2">
      {rows.map((r) => (
        <li key={r.key} className="min-w-0">
          <button
            type="button"
            aria-pressed={picked === r.key}
            aria-label={`${name(r.key)}, ${visitWords(r.n)}`}
            onClick={() => onPick(picked === r.key ? "" : r.key)}
            className={`flex min-h-8 min-w-0 items-center gap-2 rounded-sm bg-card px-2.5 text-left text-[13px] text-text focus-visible:shadow-focus ${picked === r.key ? "shadow-picked" : "shadow-chip hover:bg-hover"}`}
          >
            {mark(r.key)}
            <span className="font-medium text-ink tabular-nums">{r.n.toLocaleString("en-US")}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** `extra` leaves a phone to the days chart, so the visits stay in reach; one that's filtering stays, to turn it off. */
function Part({ title, extra = false, children }: { title: string; extra?: boolean; children: React.ReactNode }) {
  return (
    <section aria-label={title} className={`min-w-0 flex-col gap-2 border-line-light px-4 py-4 not-last:border-b @[560px]:flex @[560px]:not-last:border-r @[560px]:not-last:border-b-0 @[760px]:px-6 ${extra ? "hidden" : "flex"}`}>
      <h2 className="text-[13px] font-medium text-muted">{title}</h2>
      {children}
    </section>
  );
}

export function VisitsSummary({
  days,
  countries,
  sources,
  country,
  source,
  onCountry,
  onSource,
  sourceIcon,
}: {
  days: Day[];
  countries: Count[];
  sources: Count[];
  country: string;
  source: string;
  onCountry: (code: string) => void;
  onSource: (key: string) => void;
  sourceIcon: (key: string) => React.ReactNode;
}) {
  return (
    <div className="@container border-b border-line">
      <div className="grid min-w-0 grid-cols-1 @[560px]:grid-cols-[1.5fr_1fr_1.3fr]">
        <Part title="Visits by day">
          <Days days={days} />
        </Part>
        <Part title="Countries" extra={!country}>
          {countries.length ? <Chips rows={countries} picked={country} onPick={onCountry} name={countryName} mark={(k) => <CountryFlag code={k} height={14} />} /> : <p className="text-[13px] text-faint">Not known</p>}
        </Part>
        <Part title="Sources" extra={!source}>
          <Chips
            rows={sources}
            picked={source}
            onPick={onSource}
            name={(k) => k}
            mark={(k) => (
              <>
                <span className="flex shrink-0">{sourceIcon(k)}</span>
                <span className="min-w-0 wrap-anywhere">{k}</span>
              </>
            )}
          />
        </Part>
      </div>
    </div>
  );
}
