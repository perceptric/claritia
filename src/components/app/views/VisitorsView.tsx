"use client";

// Visitors (docs/m1-website-intelligence.md 8.4): the last day's visits, refreshed every 10 seconds. A visit that a
// form, booking, sign-in or email click tied to a person shows their name and how they were matched (039). New visits
// slide in at the top. Before the first event, the setup steps (VisitorsSetup) take the screen.

import { useEffect, useState } from "react";
import { Eye } from "../../Icons";
import { applyFilters, cleanFilters, type Filter, type FilterField } from "@/lib/filters";
import { persona } from "@/lib/web/names";
import { Badge, Button, Empty, ErrorNote, Loading, must, Page, Panel, Td, Th, timeAgo, useLoad, type Tone, type ViewProps } from "../ui";
import { FilterBar, useFilters } from "../FilterBar";
import { VisitorsSetup } from "./VisitorsSetup";

export type Visit = {
  id: string;
  started_at: string;
  country: string | null;
  city: string | null;
  ref_class: string | null;
  source: string | null;
  referrer_host: string | null;
  device_type: string | null;
  policy: string;
  account_id: string | null;
  account_name: string | null;
  account_domain: string | null;
  account_source: string | null;
  person_id: string | null;
  person_email: string | null;
  person_level: string | null;
  pageviews: number;
  engaged_s: number;
  pages: string[];
  page_times: string[];
  device_id: string | null;
  contact_id: string | null;
  person_name: string | null;
  person_title: string | null;
  /** What tied the visit to the person: identity_evidence.source. */
  match_source: string | null;
  /** The match happened during this visit. */
  matched_here: boolean;
};

export type SiteHealth = {
  id: string;
  domain: string;
  extra_domains: string[];
  site_key: string;
  proxy_secret: string;
  install_mode: string | null;
  last_event_at: string | null;
  paused: boolean;
  sessions_24h: number;
  identified_24h: number;
  with_account_24h: number;
};

export const LEVEL_TONE: Record<string, Tone> = { verified: "green", asserted: "brand", probable: "amber" };
const REF_LABEL: Record<string, string> = {
  search: "Search",
  ai_assistant: "AI",
  review_site: "Reviews",
  social: "Social",
  partner: "Partner",
  email: "Email",
  paid: "Paid",
  direct: "Direct",
  other: "Referral",
};

export const MATCH_LABEL: Record<string, string> = {
  form: "Form",
  booking: "Booking",
  identify: "Sign-in",
  identify_signed: "Sign-in",
  gate: "Gated content",
  email_link: "Email click",
  page_link: "Link",
  hutk: "HubSpot",
  crm: "CRM",
  crm_merge: "CRM",
  manual_merge: "Merged by hand",
};
const MATCH_CHOICES = ["form", "booking", "identify", "gate", "email_link", "page_link", "hutk", "crm", "manual_merge"].map((value) => ({ value, label: MATCH_LABEL[value]! }));
const matchKind = (v: Visit) => (v.match_source === "identify_signed" ? "identify" : v.match_source === "crm_merge" ? "crm" : v.match_source);

export const activeTime = (s: number) => (s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`);

const VISIT_FIELDS: FilterField<Visit>[] = [
  { key: "company", label: "Company", type: "text", get: (v) => v.account_name ?? v.account_domain },
  { key: "known", label: "Known person", type: "bool", get: (v) => !!v.person_id },
  { key: "match", label: "Matched by", type: "enum", options: MATCH_CHOICES, get: matchKind },
  { key: "source", label: "Source", type: "enum", options: Object.entries(REF_LABEL).map(([value, label]) => ({ value, label })), get: (v) => v.ref_class ?? "direct" },
  { key: "page", label: "Page", type: "text", get: (v) => v.pages },
  { key: "pages", label: "Pages viewed", type: "number", get: (v) => v.pageviews },
  { key: "active", label: "Active time", type: "number", unit: "min", get: (v) => v.engaged_s / 60 },
  { key: "referrer", label: "Referrer", type: "text", get: (v) => v.referrer_host },
  { key: "country", label: "Country", type: "text", get: (v) => v.country },
  { key: "city", label: "City", type: "text", get: (v) => v.city },
  {
    key: "device",
    label: "Device",
    type: "enum",
    options: [
      { value: "desktop", label: "Desktop" },
      { value: "mobile", label: "Mobile" },
      { value: "tablet", label: "Tablet" },
      { value: "other", label: "Other" },
    ],
    get: (v) => v.device_type,
  },
  {
    key: "level",
    label: "Person match",
    type: "enum",
    options: [
      { value: "verified", label: "Verified" },
      { value: "asserted", label: "Asserted" },
      { value: "probable", label: "Probable" },
    ],
    get: (v) => v.person_level,
  },
];

const AI: Filter = { field: "source", op: "is", values: ["ai_assistant"] };
const FORM: Filter = { field: "match", op: "is", values: ["form"] };
const VISIT_PRESETS: { name: string; filters: Filter[] }[] = [
  { name: "With a company", filters: [{ field: "company", op: "not_empty", values: [] }] },
  { name: "Known people", filters: [{ field: "known", op: "is", values: ["true"] }] },
  { name: "Filled a form", filters: [FORM] },
  { name: "From AI", filters: [AI] },
  { name: "Unknown", filters: [{ field: "company", op: "empty", values: [] }, { field: "known", op: "is", values: ["false"] }] },
];

/** Two initials from a name or an email: "Jane Doe" is JD, "raj.patel@x.com" is RP. */
export const initialsOf = (label: string) =>
  label
    .replace(/@.*/, "")
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

/** The visitor's square avatar: initials on their color. A known person shows their own initials (label). */
export function VisitorAvatar({ code, label, size = 24 }: { code: string; label?: string | null; size?: number }) {
  const p = persona(code);
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center font-mono font-medium"
      style={{ width: size, height: size, background: `${p.color}1f`, border: `1px solid ${p.color}55`, color: p.color, fontSize: size * 0.4 }}
    >
      {(label && initialsOf(label)) || p.initials}
    </span>
  );
}

const codeOf = (v: Visit) => v.device_id ?? v.id;
const nameOf = (v: Visit) => v.person_name ?? v.person_email ?? persona(codeOf(v)).name;
/** Under the name: the title and, when the name came from a contact, the email. */
const subOf = (v: Visit) => [v.person_title, v.person_name ? v.person_email : null].filter(Boolean).join(" · ");

/** How a known visitor was matched: green when it happened in this visit. */
function MatchTag({ v }: { v: Visit }) {
  if (v.match_source) return <Badge tone={v.matched_here ? "green" : "gray"}>{MATCH_LABEL[v.match_source] ?? v.match_source}</Badge>;
  return v.person_level ? <Badge tone={LEVEL_TONE[v.person_level] ?? "gray"}>{v.person_level}</Badge> : null;
}
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

export function VisitorsView({ sb, ws, role, navigate }: ViewProps) {
  const sites = useLoad(async () => must(await sb.rpc("site_health", { p_ws: ws.id })) as SiteHealth[], ws.id);
  const visits = useLoad(async () => must(await sb.rpc("visitors_live", { p_ws: ws.id, p_hours: 24, p_limit: 200 })) as Visit[], ws.id);
  const reload = visits.reload;
  const reloadSites = sites.reload;
  const [stored, setFilters] = useFilters("visitors", ws.id);
  const filters = cleanFilters(stored, VISIT_FIELDS as FilterField<never>[]);
  const [openId, setOpenId] = useState<string | null>(null);
  // The visits on screen when the feed first loaded: every later one slides in.
  const [firstIds, setFirstIds] = useState<Set<string> | null>(null);
  if (visits.data && !firstIds) setFirstIds(new Set(visits.data.map((v) => v.id)));

  useEffect(() => {
    const t = setInterval(() => {
      reload();
      reloadSites();
    }, 10_000);
    return () => clearInterval(t);
  }, [reload, reloadSites]);

  if (sites.error || visits.error) {
    return (
      <Page icon={<Eye size={14} />} title="Visitors">
        <ErrorNote message={sites.error || visits.error} />
      </Page>
    );
  }
  if (!sites.data || !visits.data) {
    return (
      <Page icon={<Eye size={14} />} title="Visitors">
        <Loading />
      </Page>
    );
  }
  if (!sites.data.some((s) => s.last_event_at)) return <VisitorsSetup sb={sb} ws={ws} role={role} sites={sites.data} onChange={reloadSites} />;

  const all = visits.data;
  const rows = applyFilters(all, filters, VISIT_FIELDS);
  const open = all.find((v) => v.id === openId) ?? null;
  const stats = [
    { label: "Visits", value: all.length },
    { label: "Companies", value: new Set(all.map((v) => v.account_id).filter(Boolean)).size },
    { label: "Known people", value: new Set(all.map((v) => v.person_id).filter(Boolean)).size },
    { label: "Filled a form", value: new Set(applyFilters(all, [FORM], VISIT_FIELDS).map((v) => v.person_id)).size },
    { label: "From AI", value: applyFilters(all, [AI], VISIT_FIELDS).length },
  ];
  return (
    <Page
      icon={<Eye size={14} />}
      title="Visitors"
      count={rows.length}
      flush
    >
      <FilterBar sb={sb} wsId={ws.id} screen="visitors" fields={VISIT_FIELDS as FilterField<never>[]} filters={filters} onChange={setFilters} presets={VISIT_PRESETS} allLabel="All visits" />
      <div className="grid grid-cols-2 border-b border-line bg-canvas md:grid-cols-5">
        {stats.map((x, i) => (
          <div key={x.label} className={`px-4 py-3 md:px-5 ${i ? "border-l border-line" : ""}`}>
            <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-muted">{x.label}</div>
            <div className="mt-1 text-[22px] font-medium tabular-nums tracking-[-0.02em]">{x.value.toLocaleString("en-US")}</div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-line bg-canvas px-4 py-2 font-mono text-[11px] text-muted md:px-5">
        <span>Last 24h</span>
        <span className="ml-auto">{sites.data.map((s) => `${s.domain} ${s.last_event_at ? timeAgo(s.last_event_at) : "—"}`).join(" · ")}</span>
      </div>
      {!rows.length ? (
        all.length ? (
          <Empty icon={<Eye size={16} />} title="No visits match">
            <Button variant="ghost" className="mt-2" onClick={() => setFilters([])}>
              Clear filters
            </Button>
          </Empty>
        ) : (
          <Listening domains={sites.data.map((s) => s.domain)} />
        )
      ) : (
        <Panel className="m-0 border-0">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <Th>Visitor</Th>
                <Th>Company</Th>
                <Th>Pages</Th>
                <Th className="text-right">Active</Th>
                <Th>Source</Th>
                <Th>Time</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((v) => (
                <tr
                  key={v.id}
                  onClick={() => setOpenId(v.id)}
                  className={`cursor-pointer hover:bg-hover ${v.id === openId ? "bg-hover" : ""} ${firstIds && !firstIds.has(v.id) ? "clr-arrive clr-flash" : ""}`}
                >
                  <Td>
                    <span className="flex items-center gap-2.5">
                      <VisitorAvatar code={codeOf(v)} label={v.person_name ?? v.person_email} size={v.person_id ? 28 : 24} />
                      <span className="flex min-w-0 flex-col">
                        <span className={`truncate font-medium ${v.person_id ? "text-ink" : ""}`}>{nameOf(v)}</span>
                        {subOf(v) ? <span className="truncate text-[12px] text-muted">{subOf(v)}</span> : null}
                      </span>
                      <MatchTag v={v} />
                    </span>
                  </Td>
                  <Td>
                    {v.account_id ? (
                      <span className="flex items-center gap-2">
                        <span>{v.account_name ?? v.account_domain}</span>
                        {v.account_source === "vendor_network" || v.account_source === "learned_network" ? <Badge>By network</Badge> : null}
                      </span>
                    ) : (
                      <span className="text-muted">Unknown{v.country ? ` · ${v.country}` : ""}</span>
                    )}
                  </Td>
                  <Td className="max-w-[300px] truncate font-mono text-[12px]">
                    {v.pages.slice(0, 3).join("  ")}
                    {v.pageviews > 3 ? <span className="text-faint">{`  +${v.pageviews - 3}`}</span> : null}
                  </Td>
                  <Td className="text-right font-mono text-[12px] tabular-nums">{activeTime(v.engaged_s)}</Td>
                  <Td>
                    <span className="flex items-center gap-2">
                      <Badge tone={v.ref_class === "ai_assistant" ? "brand" : "gray"}>{REF_LABEL[v.ref_class ?? "direct"] ?? v.ref_class}</Badge>
                      <span className="truncate text-[12px] text-muted">{v.referrer_host ?? v.source ?? ""}</span>
                    </span>
                  </Td>
                  <Td className="font-mono text-[12px] text-muted">{timeAgo(v.started_at)}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
      {open ? <VisitPanel v={open} onClose={() => setOpenId(null)} onAccount={(id) => navigate("accounts", id)} onContact={(id) => navigate("contacts", id)} /> : null}
    </Page>
  );
}

/** One visit: who, from where, and every page in order. */
function VisitPanel({ v, onClose, onAccount, onContact }: { v: Visit; onClose: () => void; onAccount: (id: string) => void; onContact: (id: string) => void }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const tiles = [
    { label: "Pages", value: String(v.pageviews) },
    { label: "Active", value: activeTime(v.engaged_s) },
    { label: "Source", value: REF_LABEL[v.ref_class ?? "direct"] ?? v.ref_class ?? "—" },
    { label: "Started", value: clock(v.started_at) },
  ];
  return (
    <>
      <div className="fixed inset-0 z-[80] bg-ink/10" onClick={onClose} aria-hidden="true" />
      <aside role="dialog" aria-modal="true" aria-label={nameOf(v)} className="fixed inset-y-0 right-0 z-[81] flex w-full max-w-[440px] flex-col border-l border-line bg-panel">
        <div className="flex items-start gap-3 border-b border-line px-5 py-4">
          <VisitorAvatar code={codeOf(v)} label={v.person_name ?? v.person_email} size={40} />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[15px] font-medium">{nameOf(v)}</h2>
            <p className="truncate text-[12.5px] text-muted">{[v.account_name ?? v.account_domain, [v.city, v.country].filter(Boolean).join(", "), v.device_type].filter(Boolean).join(" · ") || "Unknown"}</p>
          </div>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
        </div>
        <div className="grid grid-cols-4 border-b border-line">
          {tiles.map((x, i) => (
            <div key={x.label} className={`px-4 py-3 ${i ? "border-l border-line" : ""}`}>
              <div className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-muted">{x.label}</div>
              <div className="mt-1 truncate text-[14px] font-medium">{x.value}</div>
            </div>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          {v.person_id ? (
            <div className="flex flex-col gap-1 border-b border-line px-5 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[13px] font-medium">{v.person_name ?? v.person_email}</span>
                {v.person_level ? <Badge tone={LEVEL_TONE[v.person_level] ?? "gray"}>{v.person_level}</Badge> : null}
              </div>
              {v.person_title ? <span className="text-[12.5px] text-body">{v.person_title}</span> : null}
              {v.person_name && v.person_email ? <span className="font-mono text-[12px] text-muted">{v.person_email}</span> : null}
              {v.match_source ? (
                <span className="flex items-center gap-2 pt-1 text-[12.5px] text-body">
                  <Badge tone={v.matched_here ? "green" : "gray"}>{MATCH_LABEL[v.match_source] ?? v.match_source}</Badge>
                  {v.matched_here ? "In this visit" : "On an earlier visit"}
                </span>
              ) : null}
            </div>
          ) : null}
          <div className="border-b border-line px-5 py-2.5 text-[12.5px] text-body">
            From <span className="font-medium text-ink">{v.referrer_host ?? v.source ?? "direct"}</span>
          </div>
          <ol>
            {v.pages.map((path, i) => (
              <li key={`${path}${i}`} className="flex items-center gap-3 border-b border-line px-5 py-2">
                <span className="w-16 shrink-0 font-mono text-[11px] text-muted">{v.page_times?.[i] ? clock(v.page_times[i]) : ""}</span>
                <span className="w-4 shrink-0 font-mono text-[11px] text-faint">{i + 1}</span>
                <span className="truncate font-mono text-[12.5px]">{path}</span>
              </li>
            ))}
          </ol>
          {v.pageviews > v.pages.length ? <p className="px-5 py-2 font-mono text-[11px] text-faint">+{v.pageviews - v.pages.length} more</p> : null}
        </div>
        {v.account_id || v.contact_id ? (
          <div className="flex flex-wrap gap-2 border-t border-line px-5 py-3">
            {v.contact_id ? <Button onClick={() => onContact(v.contact_id!)}>Open contact</Button> : null}
            {v.account_id ? (
              <Button variant={v.contact_id ? "ghost" : "primary"} onClick={() => onAccount(v.account_id!)}>
                Open account
              </Button>
            ) : null}
          </div>
        ) : null}
      </aside>
    </>
  );
}

/** No visits in the window: a scanner over an empty feed, so it's clear the screen is live. Still when motion is off. */
function Listening({ domains }: { domains: string[] }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-20 text-center" role="status">
      <span className="frame relative mb-1 flex size-14 flex-col justify-center gap-1.5 overflow-hidden border border-line bg-panel px-2.5" aria-hidden="true">
        <span className="h-1 w-full bg-hover" />
        <span className="h-1 w-3/4 bg-hover" />
        <span className="h-1 w-5/6 bg-hover" />
        <span className="clr-scan absolute inset-x-0 top-0 h-px bg-brand" style={{ "--scan-h": "55px" } as React.CSSProperties} />
      </span>
      <p className="text-[15px] font-medium tracking-[-0.01em]">No visits in the last 24 hours</p>
      <p className="flex items-center gap-2 font-mono text-[11.5px] text-muted">
        <span className="clr-blink size-1.5 bg-success" aria-hidden="true" />
        {domains.join("  ")}
      </p>
    </div>
  );
}
