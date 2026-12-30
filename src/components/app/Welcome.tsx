"use client";

// The guided setup after sign-up (docs/signup.md), shown to a new workspace's owner in place of the app, like
// Omniscient's welcome flow and Arrowsterr's onboarding: name the team and give the website (its brand is read for the
// forms), pick the tools customers come through and the domain to send from (docs/audienceful-gaps-plan.md G1), pick
// a first form, and invite the team. Every step but the first can be skipped. The step is kept on this computer, so a
// reload comes back to it; "done" ends it. The rules are in src/lib/setup.ts. Each step is a setup page (Wizard.tsx)
// beside a picture of what it makes, in the name being typed and, once their website is read, their logo.

import { AiMark } from "./Ai";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { BrandStart, StartKind } from "@/lib/brandStart";
import { tokenFonts } from "@/lib/design/fonts";
import { DEFAULT_TOKENS, type Tokens } from "@/lib/forms/brand";
import { PAGE_TOOLS } from "@/lib/sources/details";
import { AUTOMATION_APPS } from "@/lib/oauth/apps";
import { catOf } from "@/lib/sources/appGroups";
import { cleanDomain, FIRST_FORMS, guessTeam, nextStep, parseInvites, SETUP_STEPS, toolsShown, type SetupStep } from "@/lib/setup";
import { Check, Search } from "../Icons";
import { RequestApp } from "./views/RequestApp";
import { Records } from "./views/DnsRecords";
import { Logo } from "../Logo";
import { dropStart, readStart } from "./AuthScreen";
import { BrandLogo } from "./BrandLogo";
import { BrandHead, brandLookChanged, BrandLookProvider, useBrandLook, useSiteHint } from "./BrandLook";
import { PageLookProvider, type PageLook } from "./Hue";
import { WizardFrame, WizardScreen } from "./Wizard";
import { BrowserPicture, ConnectPicture, MailPicture, PeoplePicture } from "./WizardPictures";
import { typedHost } from "@/lib/pages/siteWords";
import { Badge, Button, ErrorNote, errorText, Field, Input, must, postJson, Spinner, type Route, type ViewProps } from "./ui";

const key = (ws: string, part = "") => `claritia:setup:${ws}${part}`;
export function readSetup(ws: string, part = ""): string | null {
  try {
    return localStorage.getItem(key(ws, part));
  } catch {
    return null;
  }
}
function keep(ws: string, value: string, part = "") {
  try {
    localStorage.setItem(key(ws, part), value);
  } catch {}
}

/** Tries a call again after a hiccup (network, busy, a server error), with growing waits. A refusal is not tried again. */
async function retry<T>(fn: () => Promise<T>, tries = 3): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      const text = errorText(e);
      const hiccup = /fetch|network|timeout|took too long|busy|try again|5\d\d|429/i.test(text);
      if (!hiccup || i >= tries - 1) throw e;
      await new Promise((r) => setTimeout(r, 600 * (i + 1)));
    }
  }
}

const pick = "press flex min-h-11 w-full min-w-0 items-center gap-3 rounded-sm bg-card px-4 text-left text-[14px] font-medium text-ink shadow-outline hover:bg-hover disabled:opacity-50";

/** Each step's tint, the hue of the part of the app it sets up. */
const LOOKS: Record<SetupStep, PageLook> = {
  team: { hue: "lilac", icon: null },
  tools: { hue: "sky", icon: null },
  domain: { hue: "amber", icon: null },
  form: { hue: "sage", icon: null },
  invite: { hue: "teal", icon: null },
};

type PageProps = { /** This page is the whole setup: no steps on top. */ alone?: boolean; step: SetupStep; email: string; onSignOut: () => void; title: string; sub?: string; stage: React.ReactNode; foot?: React.ReactNode; wide?: boolean; children: React.ReactNode };

/** One step's page. Signed in with the wrong account: sign out on top, before anything is set up under it. */
function StepPage({ alone = false, step, email, onSignOut, title, sub, stage, foot, wide = false, children }: PageProps) {
  return (
    <main className="h-dvh bg-card">
      <PageLookProvider look={LOOKS[step]}>
        <WizardFrame
          mark={<Logo />}
          step={SETUP_STEPS.indexOf(step) + 1}
          of={alone ? 1 : SETUP_STEPS.length}
          size={wide ? "lg" : "md"}
          stage={stage}
          stepKey={step}
          end={
            <span className="flex min-w-0 flex-wrap items-center justify-end gap-x-3 px-2 text-[13px] text-muted">
              <span className="wrap-anywhere max-[640px]:hidden">{email}</span>
              <button type="button" className="font-medium text-ink underline-offset-4 hover:underline" onClick={onSignOut}>
                Sign out
              </button>
            </span>
          }
        >
          <WizardScreen title={title} sub={sub} foot={foot}>
            {children}
          </WizardScreen>
        </WizardFrame>
      </PageLookProvider>
    </main>
  );
}

type Props = Pick<ViewProps, "sb" | "session" | "navigate"> & {
  ws: ViewProps["ws"] & { named?: boolean };
  step: SetupStep;
  onStep: (s: SetupStep | null) => void;
  onNamed: (name: string) => void;
};

export function Welcome(props: Props) {
  const { sb, session, ws, step, onStep, navigate } = props;
  // Each finished or skipped step is counted once in audit_log (169_setup_steps.sql), for the sign-up funnel; "done"
  // also queues the welcome email. Counting never holds up the setup.
  const record = (name: string, data: Record<string, unknown> = {}) =>
    void retry(async () => must(await sb.rpc("setup_step", { p_ws: ws.id, p_step: name, p_data: data }))).catch(() => undefined);
  const go = (s: SetupStep | null) => {
    keep(ws.id, s ?? "done");
    onStep(s);
  };
  // The end: the form just made opens in the Studio, else Forms.
  const finish = (to?: [Route, string]) => {
    const form = readSetup(ws.id, ":form");
    if (to) record(`${step}.skip`);
    record("done", form ? { form } : {});
    go(null);
    if (to) navigate(to[0], to[1]);
    else if (start && !form) openStart(start);
    else navigate("forms", form ?? "");
  };
  // From a template on the website: its brand is the whole setup, then the template opens.
  const [start] = useState(readStart);
  const openStart = (s: BrandStart) => {
    dropStart();
    if (window.location.pathname + window.location.search === s.path) return;
    window.history.replaceState(null, "", s.path);
    window.dispatchEvent(new PopStateEvent("popstate"));
  };
  const finishStart = (s: BrandStart, site: string) => {
    record("team");
    record("done", { template: s.kind, site: !!site });
    openStart(s);
    go(null);
  };
  const next = (skipped = false) => {
    record(skipped ? `${step}.skip` : step);
    const n = nextStep(step);
    if (n) go(n);
    else finish();
  };
  // The name and website as they're typed, for the pictures.
  const [typing, setTyping] = useState<{ name: string; site: string } | null>(null);
  const page = { step, email: session.user.email ?? "", onSignOut: () => void sb.auth.signOut() };
  const shared = { ...props, next, page };

  return (
    <BrandLookProvider sb={sb} ws={ws.id} name={typing?.name ?? ws.name} site={typing ? typedHost(typing.site) : undefined}>
      {step === "team" && start ? <BrandStep {...shared} start={start} onTyping={setTyping} onDone={(site) => finishStart(start, site)} /> : null}
      {step === "team" && !start ? <TeamStep {...shared} onTyping={setTyping} /> : null}
      {step === "tools" ? <ToolsStep {...shared} /> : null}
      {step === "domain" ? <DomainStep {...shared} /> : null}
      {step === "form" ? <FormStep {...shared} finish={finish} /> : null}
      {step === "invite" ? <InviteStep {...shared} /> : null}
    </BrandLookProvider>
  );
}

type StepProps = Props & { next: (skipped?: boolean) => void; page: Pick<PageProps, "step" | "email" | "onSignOut"> };
const FORM = "setup-step";

/** The team's name and website. The website's brand is read into a brand kit the first form wears. */
function TeamStep({ sb, session, ws, onNamed, next, page, onTyping }: StepProps & { onTyping: (t: { name: string; site: string } | null) => void }) {
  const guess = guessTeam(session.user.email ?? "");
  const [name, setName] = useState(ws.named === false ? guess.name : ws.name);
  const [site, setSite] = useState(guess.site);
  const [busy, setBusy] = useState<"" | "name" | "site">("");
  const [error, setError] = useState("");
  const host = typedHost(site);
  useEffect(() => {
    onTyping({ name, site });
  }, [onTyping, name, site]);

  async function save() {
    const n = name.trim();
    if (!n) return setError("Enter your team name.");
    setError("");
    setBusy("name");
    try {
      await retry(async () => must(await sb.rpc("workspace_name_set", { p_ws: ws.id, p_name: n })));
      onNamed(n);
      const url = site.trim();
      if (url) {
        setBusy("site");
        try {
          const r = await retry(() => postJson<{ kitId?: string }>(session, "/api/forms/scan", { workspaceId: ws.id, url }));
          if (r.kitId) keep(ws.id, r.kitId, ":kit");
          brandLookChanged(ws.id);
        } catch (e) {
          const text = errorText(e);
          // A wrong address is fixed here; a site that can't be read now is read later from Email › Brand.
          if (/address|private network/i.test(text)) {
            setBusy("");
            return setError(text);
          }
        }
      }
      next();
    } catch (e) {
      setError(errorText(e));
      setBusy("");
    }
  }

  return (
    <StepPage
      {...page}
      title="Set up your team"
      sub="Your website's logo and colors are applied to your forms and emails."
      stage={<BrowserPicture url={host || "yourcompany.com"} blank={!host} head={<BrandHead look={{ name: name.trim(), site: host, logo: null }} />} />}
      foot={
        <Button type="submit" form={FORM} disabled={!!busy} busy={!!busy}>
          {busy === "site" ? "Importing your brand…" : busy ? "Saving…" : "Continue"}
        </Button>
      }
    >
      <form
        id={FORM}
        className="flex min-w-0 flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label="Team name">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Acme" autoFocus maxLength={80} />
        </Field>
        <Field label="Website">
          <Input value={site} onChange={(e) => setSite(e.target.value)} placeholder="acme.com" inputMode="url" autoCapitalize="none" spellCheck={false} />
        </Field>
        <ErrorNote message={error} />
      </form>
    </StepPage>
  );
}

type Scan = { kitId?: string; tokens?: Partial<Tokens>; logo?: string };
const StartPreview = lazy(() => import("./StartPreview").then((m) => ({ default: m.StartPreview })));
const OPENS: Record<StartKind, string> = { workflow: "Open the workflow", form: "Open the form", email: "Open the email" };
const SWATCHES = ["buttonBg", "accent", "text", "background"] as const;

/** What was read from the website: its colors, its type and its button, as they are. */
function BrandFound({ tokens }: { tokens: Partial<Tokens> }) {
  const t = { ...DEFAULT_TOKENS, ...tokens };
  const colors = [...new Set(SWATCHES.flatMap((k) => (tokens[k] ? [tokens[k]!.toLowerCase()] : [])))];
  const family = tokenFonts({ font: t.headingFont || t.font })[0];
  const rows: [string, React.ReactNode][] = [
    ...(colors.length ? [["Colors", <span key="c" className="flex gap-1.5">{colors.map((c) => <i key={c} className="size-7 rounded-sm shadow-chip" style={{ background: c }} />)}</span>] as [string, React.ReactNode]] : []),
    ...(family ? [["Type", <span key="t" className="min-w-0 text-[18px] font-semibold wrap-anywhere text-ink" style={{ fontFamily: t.headingFont || t.font }}>{family}</span>] as [string, React.ReactNode]] : []),
    ...(tokens.buttonBg ? [["Buttons", <span key="b" className="px-4 py-1.5 text-[13px]" style={{ background: t.buttonBg, color: t.buttonText, borderRadius: t.buttonRadius, fontWeight: t.buttonWeight, fontFamily: t.font }}>Continue</span>] as [string, React.ReactNode]] : []),
  ];
  return (
    <dl aria-label="Imported brand" className="flex flex-col gap-2">
      {rows.map(([label, value], i) => (
        <div key={label} className="anim-rise-sm flex min-h-14 min-w-0 items-center justify-between gap-4 rounded-md px-4 py-2 shadow-outline" style={{ animationDelay: `${i * 120}ms` }}>
          <dt className="text-[13px] text-muted">{label}</dt>
          <dd className="flex min-w-0 justify-end">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The one screen of someone who came from a template on the website: their brand, read from the address they typed
 * there, then the template opens in it. */
function BrandStep({ sb, session, ws, onNamed, page, onTyping, start, onDone }: StepProps & { onTyping: (t: { name: string; site: string } | null) => void; start: BrandStart; onDone: (site: string) => void }) {
  const [name, setName] = useState(() => (ws.named === false ? guessTeam(start.site ? `team@${start.site}` : (session.user.email ?? "")).name : ws.name));
  const [site, setSite] = useState(() => start.site || guessTeam(session.user.email ?? "").site);
  const [found, setFound] = useState<{ site: string; tokens: Partial<Tokens> | null; logo: string | null } | null>(null);
  const [busy, setBusy] = useState<"" | "name" | "site">("");
  const [error, setError] = useState("");
  const host = typedHost(site);
  useEffect(() => {
    onTyping({ name, site });
  }, [onTyping, name, site]);

  const read = async (url: string) => {
    setBusy("site");
    setError("");
    try {
      // The same address again (a reload) reads into the same brand. Another address is a brand of its own, so nothing of
      // the first one's look or logo stays on it.
      const kept = readSetup(ws.id, ":kit");
      const same = kept && readSetup(ws.id, ":site") === url ? kept : null;
      const r = await retry(() => postJson<Scan>(session, "/api/forms/scan", { workspaceId: ws.id, url, ...(same ? { kitId: same } : {}) }));
      if (r.kitId) {
        keep(ws.id, r.kitId, ":kit");
        keep(ws.id, url, ":site");
        if (kept && !same) await retry(async () => must(await sb.rpc("workspace_brand_set", { p_ws: ws.id, p_kit: r.kitId })));
      }
      brandLookChanged(ws.id);
      setFound({ site: url, tokens: r.tokens ?? null, logo: r.logo ?? null });
    } catch (e) {
      const text = errorText(e);
      // A wrong address is fixed here; any other site is read again later in Settings › Brand.
      if (/address|private network/i.test(text)) setError(text);
      else setFound({ site: url, tokens: null, logo: null });
    }
    setBusy("");
  };
  // The address typed on the website is read at once.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current || !start.site) return;
    asked.current = true;
    void read(start.site);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it opens
  }, []);

  // Their logo, once it's read.
  const look = useBrandLook();
  const url = site.trim();
  const fresh = !!url && found?.site !== url;
  async function save() {
    if (fresh) return read(url);
    const n = name.trim();
    if (!n) return setError("Enter your team name.");
    setError("");
    setBusy("name");
    try {
      await retry(async () => must(await sb.rpc("workspace_name_set", { p_ws: ws.id, p_name: n })));
      onNamed(n);
      onDone(url);
    } catch (e) {
      setError(errorText(e));
      setBusy("");
    }
  }

  const sketch = <BrowserPicture url={host || "yourcompany.com"} blank={!host} head={<BrandHead look={look} />} />;
  return (
    <StepPage
      {...page}
      alone
      title="Your brand"
      sub={`Applied to your ${start.kind}, and to everything you make next.`}
      stage={
        found?.tokens && !fresh ? (
          <Suspense fallback={sketch}>
            <StartPreview start={start} name={name.trim() || host} tokens={found.tokens} logo={found.logo}>
              {sketch}
            </StartPreview>
          </Suspense>
        ) : (
          sketch
        )
      }
      foot={
        <Button type="submit" form={FORM} disabled={!!busy} busy={!!busy}>
          {busy === "site" ? "Importing your brand…" : busy ? "Saving…" : fresh ? "Import brand" : OPENS[start.kind]}
        </Button>
      }
    >
      <form
        id={FORM}
        className="flex min-w-0 flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label="Website">
          <Input value={site} onChange={(e) => setSite(e.target.value)} placeholder="acme.com" inputMode="url" autoCapitalize="none" spellCheck={false} disabled={busy === "site"} />
        </Field>
        <Field label="Team name">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Acme" maxLength={80} />
        </Field>
        {found && !fresh ? found.tokens ? <BrandFound tokens={found.tokens} /> : <p role="status" className="text-[13px] text-muted">The brand couldn&apos;t be read from {found.site}. Set it in Settings › Brand.</p> : null}
        <ErrorNote message={error} />
      </form>
    </StepPage>
  );
}

/** The tools the setup offers: every tool a form sends to or hears from, then Zapier and Make, each in its group. */
const SETUP_TOOLS = [...PAGE_TOOLS.map((e) => ({ kind: e.kind, label: e.label, domain: e.domain, group: catOf(e) as string })), ...AUTOMATION_APPS.map((a) => ({ kind: a.id, label: a.name, domain: a.domain, group: "automation" }))];
const SETUP_GROUPS = [
  { id: "all", label: "All" },
  { id: "crm", label: "CRM" },
  { id: "email", label: "Email lists" },
  { id: "pay", label: "Payments" },
  { id: "shop", label: "Ecommerce" },
  { id: "auth", label: "Sign-in" },
  { id: "site", label: "Website" },
  { id: "form", label: "Forms" },
  { id: "automation", label: "Automation" },
].filter((g) => g.id === "all" || SETUP_TOOLS.some((t) => t.group === g.id));
const GROUP_LABEL: Record<string, string> = { crm: "CRM", email: "Email lists", pay: "Payments", shop: "Ecommerce", auth: "Sign-in", site: "Website", form: "Forms", event: "Meetings", automation: "Automation", sheets: "Sheets", work: "Tasks", docs: "Documents", chat: "Messages", growth: "Analytics and ads", warehouse: "Data warehouses", other: "Other" };

/** Connect your tools: pick every one the team uses; they're connected later on the Apps page. */
function ToolsStep({ sb, session, ws, next, page }: StepProps) {
  const [group, setGroup] = useState("all");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false);
  const shown = toolsShown(SETUP_TOOLS, group, q);
  const flip = (kind: string) => setPicked((p) => (p.includes(kind) ? p.filter((k) => k !== kind) : [...p, kind]));

  async function save() {
    setBusy(true);
    setError("");
    try {
      await retry(async () => must(await sb.rpc("picked_tools_save", { p_ws: ws.id, p_kinds: picked })));
      next();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <StepPage
      {...page}
      wide
      title="Select your tools"
      sub="You can connect them after setup."
      stage={<ConnectPicture apps={picked.flatMap((k) => SETUP_TOOLS.filter((t) => t.kind === k)).map((t) => ({ key: t.kind, logo: <BrandLogo domain={t.domain} name={t.label} size={44} />, name: t.label, line: GROUP_LABEL[t.group] }))} />}
      foot={
        <>
          <Button disabled={busy || !picked.length} busy={busy} onClick={() => void save()}>
            {busy ? "Saving…" : "Continue"}
          </Button>
          <Button variant="plain" icon={false} disabled={busy} onClick={() => next(true)}>
            Skip for now
          </Button>
        </>
      }
    >
      <div className="flex min-w-0 flex-col overflow-hidden rounded-xl bg-card shadow-rest">
        <div className="flex min-w-0 flex-col gap-3 border-b border-line p-3">
          <div className="flex min-w-0 flex-wrap gap-1.5" role="group" aria-label="Tool groups">
            {SETUP_GROUPS.map((g) => (
              <button key={g.id} type="button" aria-pressed={group === g.id} onClick={() => setGroup(g.id)} className={`press rounded-sm px-3 py-1 text-[13px] focus-visible:shadow-focus ${group === g.id ? "bg-tile font-semibold text-ink shadow-picked" : "bg-card text-body shadow-chip hover:bg-hover"}`}>
                {g.label}
              </button>
            ))}
          </div>
          <label className="relative flex min-w-0 items-center">
            <Search size={14} className="pointer-events-none absolute left-3 text-faint" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${SETUP_TOOLS.length} tools`} aria-label="Search tools" className="h-10 pl-8!" />
          </label>
        </div>
        <ul className="max-h-80 min-w-0 overflow-y-auto" aria-label="Tools">
          {shown.map((t) => {
            const on = picked.includes(t.kind);
            return (
              <li key={t.kind}>
                <button type="button" aria-pressed={on} onClick={() => flip(t.kind)} className="press flex w-full min-w-0 items-center gap-3 px-4 py-2.5 text-left hover:bg-paper focus-visible:shadow-focus">
                  <BrandLogo domain={t.domain} name={t.label} size={32} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-[14px] font-medium text-ink">{t.label}</span>
                    <span className="text-[13px] text-muted">{GROUP_LABEL[t.group] ?? ""}</span>
                  </span>
                  <span aria-hidden="true" className={`flex size-5 shrink-0 items-center justify-center rounded-full ${on ? "bg-brand text-on-brand" : "shadow-chip"}`}>
                    {on ? <Check size={12} /> : null}
                  </span>
                </button>
              </li>
            );
          })}
          {shown.length ? null : <li className="px-4 py-6 text-center text-[13px] text-muted">No matching tools.</li>}
        </ul>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5 text-[13px] text-muted">
          <span>{picked.length ? `${picked.length} selected` : "Select all that apply."}</span>
          <button type="button" className="font-medium text-ink underline-offset-2 hover:underline" onClick={() => setAsking(true)}>
            Not listed
          </button>
        </div>
      </div>
      <ErrorNote message={error} className="mt-4" />
      {asking ? <RequestApp session={session} wsId={ws.id} initial={q.trim()} onClose={() => setAsking(false)} /> : null}
    </StepPage>
  );
}

type SetupDomain = { id: string; domain: string; status: string; records: Parameters<typeof Records>[0]["records"] };

/** Send from your own domain: the domain, then its DNS records once they're made. Checking happens in Emails › Domains too. */
function DomainStep({ sb, ws, next, page }: StepProps) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [d, setD] = useState<SetupDomain | null>(null);
  const [checking, setChecking] = useState(false);
  const POLL_MS = 3000;
  // The records are made by the domain_check job a moment after the domain is added.
  useEffect(() => {
    if (!d || (d.records.length && d.status !== "pending")) return;
    const t = setInterval(() => {
      void (async () => {
        const { data } = await sb.from("sending_domains").select("id, domain, status, records").eq("id", d.id).maybeSingle();
        if (data) setD(data as SetupDomain);
      })();
    }, POLL_MS);
    return () => clearInterval(t);
  }, [sb, d]);

  async function add() {
    const domain = cleanDomain(typed);
    if (!domain) return setError("Enter a domain, such as yourdomain.com or mail.yourdomain.com.");
    setBusy(true);
    setError("");
    try {
      const id = must(await sb.rpc("sending_domain_add", { p_ws: ws.id, p_domain: domain })) as unknown as string;
      const row = must(await sb.from("sending_domains").select("id, domain, status, records").eq("workspace_id", ws.id).eq("domain", domain).maybeSingle()) as SetupDomain | null;
      setD(row ?? { id, domain, status: "pending", records: [] });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function check() {
    if (!d) return;
    setChecking(true);
    setError("");
    try {
      must(await sb.rpc("sending_domain_check_now", { p_id: d.id }));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setChecking(false);
    }
  }

  const host = d?.domain ?? cleanDomain(typed);
  return (
    <StepPage
      {...page}
      wide={!!d}
      title={d ? (d.status === "verified" ? `${d.domain} is ready` : "Add these records to your DNS") : "Enter your sending domain"}
      sub={d ? undefined : "Sending from your own domain improves deliverability."}
      stage={<MailPicture from={`hello@${host || "yourcompany.com"}`} blank={!host} state={d ? (d.status === "verified" ? "ready" : "waiting") : undefined} />}
      foot={
        d ? (
          <>
            <Button onClick={() => next()}>Continue</Button>
            {d.records.length ? (
              <Button variant="ghost" disabled={checking} busy={checking} onClick={() => void check()}>
                {checking ? "Checking…" : "Check records"}
              </Button>
            ) : null}
          </>
        ) : (
          <>
            <Button type="submit" form={FORM} disabled={busy || !typed.trim()} busy={busy}>
              {busy ? "Connecting…" : "Connect domain"}
            </Button>
            <Button variant="plain" icon={false} disabled={busy} onClick={() => next(true)}>
              Set up later
            </Button>
          </>
        )
      }
    >
      {d ? (
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="font-mono text-[13px] font-medium wrap-anywhere text-ink">{d.domain}</span>
            <Badge tone={d.status === "verified" ? "green" : "gray"}>{d.status === "verified" ? "Verified" : "Waiting for records"}</Badge>
          </div>
          {d.records.length ? (
            <Records records={d.records} />
          ) : (
            <p className="flex items-center gap-2 text-sm text-muted">
              <Spinner /> Creating your records…
            </p>
          )}
        </div>
      ) : (
        <form
          id={FORM}
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <Field label="Domain">
            <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="yourdomain.com" autoFocus autoCapitalize="none" spellCheck={false} inputMode="url" />
          </Field>
        </form>
      )}
      <ErrorNote message={error} className="mt-4" />
    </StepPage>
  );
}

/** A first form, from a gallery template. */
function FormStep({ session, ws, next, finish, page }: StepProps & { finish: (to?: [Route, string]) => void }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [at, setAt] = useState("");

  async function make(f: (typeof FIRST_FORMS)[number]) {
    setBusy(f.id);
    setError("");
    try {
      // Made once: a lost answer is never sent again, so no second copy of the form appears.
      const kitId = readSetup(ws.id, ":kit") ?? undefined;
      const r = await postJson<{ id: string }>(session, "/api/forms/templates", { workspaceId: ws.id, template: f.template, ...(kitId ? { kitId } : {}) });
      keep(ws.id, r.id, ":form");
      next();
    } catch (e) {
      setError(errorText(e));
      setBusy("");
    }
  }

  return (
    <StepPage
      {...page}
      title="Choose your first form"
      stage={<BrowserPicture url="yoursite.com" blank title={FIRST_FORMS.find((f) => f.id === (busy || at))?.label ?? ""} shows="form" />}
      foot={
        <>
          <Button variant="ghost" disabled={!!busy} onClick={() => finish(["templates", "forms"])}>
            View all templates
          </Button>
          <Button variant="plain" icon={<AiMark size={14} />} disabled={!!busy} onClick={() => finish(["forms", "new"])}>
            Create with Tia
          </Button>
        </>
      }
    >
      <div className="flex min-w-0 flex-col gap-2.5">
        {FIRST_FORMS.map((f) => (
          <button key={f.id} type="button" className={pick} disabled={!!busy} onPointerEnter={() => setAt(f.id)} onFocus={() => setAt(f.id)} onClick={() => void make(f)}>
            {busy === f.id ? <Spinner /> : null}
            <span className="min-w-0 flex-1">{busy === f.id ? "Creating your form…" : f.label}</span>
          </button>
        ))}
      </div>
      <ErrorNote message={error} className="mt-4" />
    </StepPage>
  );
}

/** Teammates by email; each gets an invite to this workspace. */
function InviteStep({ sb, session, ws, next, page }: StepProps) {
  const hint = useSiteHint();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<string[]>([]);

  async function send() {
    const emails = parseInvites(text, session.user.email ?? "");
    if (!emails.length) return setError("Enter one or more email addresses.");
    setBusy(true);
    setError("");
    const failed: string[] = [];
    let why: unknown = null;
    for (const email of emails) {
      try {
        await retry(async () => must(await sb.rpc("invite_member", { p_ws: ws.id, p_email: email })));
        setSent((s) => [...s, email]);
      } catch (e) {
        failed.push(email);
        why = e;
      }
    }
    setBusy(false);
    if (failed.length) {
      setText(failed.join(", "));
      return setError(`${failed.join(", ")} couldn't be invited. ${errorText(why)}`);
    }
    next();
  }

  const people = [...sent, ...parseInvites(text, page.email).filter((e) => !sent.includes(e))];
  return (
    <StepPage
      {...page}
      title="Invite your team"
      sub={`Each person receives an email invitation to ${ws.name}.`}
      stage={<PeoplePicture title={ws.name} rows={[page.email, ...people].map((line) => ({ name: "", line }))} />}
      foot={
        <>
          <Button type="submit" form={FORM} disabled={busy} busy={busy}>
            {busy ? "Sending…" : "Send invites"}
          </Button>
          <Button variant="plain" icon={false} disabled={busy} onClick={() => next(true)}>
            Skip for now
          </Button>
        </>
      }
    >
      <form
        id={FORM}
        className="flex min-w-0 flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <Field label="Emails">
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={hint("sam@acme.com, lee@acme.com")} autoFocus autoCapitalize="none" spellCheck={false} />
        </Field>
        {sent.length ? (
          <p className="flex flex-wrap items-center gap-1.5 text-sm text-muted">
            <Check size={14} />
            <span className="wrap-anywhere">Invited {sent.join(", ")}</span>
          </p>
        ) : null}
        <ErrorNote message={error} />
      </form>
    </StepPage>
  );
}
