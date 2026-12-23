"use client";

// The pictures over the visits table (docs/visitors-plan.md, Part 9): visits by day, the countries as flags and the
// sources with their logos. A click on a country or a source keeps only its visits; another click brings all back.

import { countryName } from "@/lib/visitors/story";
import type { Count, Day } from "@/lib/visitors/summary";
import { CountryFlag } from "../CountryFlag";
import { Tip } from "../Tip";

const FULL = 100;
/** The shortest bar for a day with a visit, in percent, so one visit still shows beside a busy day. */
const LEAST = 6;
const dayWords = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
const visitWords = (n: number) => (n === 1 ? "1 visit" : `${n.toLocaleString("en-US")} visits`);

function Days({ days }: { days: Day[] }) {
  const most = Math.max(1, ...days.map((d) => d.n));
  const total = days.reduce((n, d) => n + d.n, 0);
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div role="img" aria-label={`${visitWords(total)} in the last ${days.length} days`} className="flex h-[76px] min-w-0 items-stretch border-b border-line">
        {days.map((d) => (
          <Tip key={d.key} text={`${dayWords(d.date)}: ${visitWords(d.n)}`} className="group flex min-w-0 flex-1 items-end justify-center px-px">
            <span className="w-full max-w-[22px] rounded-t-[4px] bg-ink opacity-80 group-hover:opacity-100" style={{ height: d.n ? `${Math.max(LEAST, (d.n / most) * FULL)}%` : 0 }} />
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

function Rows({ rows, picked, onPick, mark, name }: { rows: Count[]; picked: string; onPick: (key: string) => void; mark: (key: string) => React.ReactNode; name: (key: string) => string }) {
  const most = Math.max(1, ...rows.map((r) => r.n));
  return (
    <ul className="-mx-2 flex min-w-0 flex-col">
      {rows.map((r) => (
        <li key={r.key} className="min-w-0">
          <button
            type="button"
            aria-pressed={picked === r.key}
            aria-label={`${name(r.key)}, ${visitWords(r.n)}`}
            onClick={() => onPick(picked === r.key ? "" : r.key)}
            className={`flex min-h-6 w-full min-w-0 items-center gap-2.5 rounded-sm px-2 text-left text-[13px] focus-visible:shadow-focus ${picked === r.key ? "shadow-picked" : "hover:bg-hover"}`}
          >
            {mark(r.key)}
            <span aria-hidden="true" className="h-1.5 min-w-6 flex-1 overflow-hidden rounded-full bg-chip">
              <span className="block h-full rounded-full bg-ink" style={{ width: `${(r.n / most) * FULL}%` }} />
            </span>
            <span className="min-w-5 text-right text-text tabular-nums">{r.n.toLocaleString("en-US")}</span>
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
      <div className="grid min-w-0 grid-cols-1 @[560px]:grid-cols-[1.1fr_0.9fr_1.3fr]">
        <Part title="Visits by day">
          <Days days={days} />
        </Part>
        <Part title="Countries" extra={!country}>
          {countries.length ? <Rows rows={countries} picked={country} onPick={onCountry} name={countryName} mark={(k) => <CountryFlag code={k} height={14} />} /> : <p className="text-[13px] text-faint">Not known</p>}
        </Part>
        <Part title="Sources" extra={!source}>
          <Rows
            rows={sources}
            picked={source}
            onPick={onSource}
            name={(k) => k}
            mark={(k) => (
              <span className="flex w-[96px] @[760px]:w-[112px] min-w-0 shrink-0 items-center gap-2 text-text">
                <span className="flex shrink-0">{sourceIcon(k)}</span>
                <span className="truncate" title={k}>
                  {k}
                </span>
              </span>
            )}
          />
        </Part>
      </div>
    </div>
  );
}
