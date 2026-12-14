"use client";

// The guided setup after sign-up (docs/signup.md), shown to a new workspace's owner in place of the app, like
// Omniscient's welcome flow and Arrowsterr's onboarding: name the team and give the website (its brand is read for the
// forms), connect a calendar, pick the tools customers come through and the domain to send from
// (docs/audienceful-gaps-plan.md G1), pick a first form that books a meeting, and invite the team. Every step but the first
// can be skipped. The step is kept on this computer, so it comes back after the calendar's sign-in page; "done" ends
// it. The rules are in src/lib/setup.ts.

import { useEffect, useState } from "react";
import { PAGE_TOOLS } from "@/lib/sources/details";
import { AUTOMATION_APPS } from "@/lib/oauth/apps";
import { catOf } from "@/lib/sources/appGroups";
import { templateSettings, templateById as meetingTemplate } from "@/lib/meetings/templates";
import { cleanDomain, FIRST_FORMS, guessTeam, nextStep, parseInvites, SETUP_STEPS, toolsShown, type SetupStep } from "@/lib/setup";
import { Check, Search } from "../Icons";
import { RequestApp } from "./views/RequestApp";
import { Records } from "./views/DnsRecords";
import { Logo } from "../Logo";
import { BrandLogo } from "./BrandLogo";
import { meetingsApi } from "./meetings/parts";
import { PROVIDERS } from "./meetings/MyCalendar";
import { connectCalendar, useCalendarAccounts } from "./scheduling/ConnectCalendar";
import { Badge, Button, ErrorNote, errorText, Field, Input, must, postJson, Spinner, type Route, type ViewProps } from "./ui";

const CALENDARS = PROVIDERS.filter((p) => p.id !== "zoom");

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

/**
 * The note the calendar's sign-in sent back (?error=, src/app/api/calendar/callback): our own sentences read as they
 * are; the calendar's raw answer, or anything else in the address, becomes one plain line.
 */
function backError(raw: string | null): string {
  const t = (raw ?? "").trim();
  if (!t) return "";
  return t.length <= 200 && /^[A-Z][^{}<>[\]_=:;|\\]*[.!)]$/.test(t) ? t : "Couldn't connect the calendar. Try again.";
}

const big = "font-semibold tracking-[-0.02em] text-[28px] leading-tight text-ink";
const pick = "press flex min-h-11 w-full min-w-0 items-center gap-3 rounded-full bg-card px-4 text-left text-[13.5px] font-medium text-ink shadow-outline hover:bg-hover disabled:opacity-50";
const quiet = "text-sm text-muted hover:text-ink disabled:opacity-50";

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
    else navigate("forms", form ?? "");
  };
  const next = (skipped = false) => {
    record(skipped ? `${step}.skip` : step);
    const n = nextStep(step);
    if (n) go(n);
    else finish();
  };
  const at = SETUP_STEPS.indexOf(step);

  return (
    <main className="flex min-h-screen flex-col bg-card px-6 py-8 md:px-14">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Logo />
        {/* Signed in with the wrong account: sign out here, before anything is set up under it. */}
        <p className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
          <span className="wrap-anywhere">{session.user.email}</span>
          <button type="button" className="font-medium text-ink underline-offset-4 hover:underline" onClick={() => void sb.auth.signOut()}>
            Sign out
          </button>
        </p>
      </div>
      <div className={`anim-rise my-auto w-full space-y-6 self-center py-10 ${step === "tools" ? "max-w-2xl" : "max-w-md"}`}>
        <div className="flex gap-1.5" role="progressbar" aria-label="Setup" aria-valuemin={1} aria-valuemax={SETUP_STEPS.length} aria-valuenow={at + 1}>
          {SETUP_STEPS.map((s, i) => (
            <span key={s} className={`h-1 flex-1 rounded-full ${i <= at ? "bg-brand" : "bg-line"}`} />
          ))}
        </div>
        {step === "team" ? <TeamStep {...props} next={next} /> : null}
        {step === "calendar" ? <CalendarStep {...props} next={next} /> : null}
        {step === "tools" ? <ToolsStep {...props} next={next} /> : null}
        {step === "domain" ? <DomainStep {...props} next={next} /> : null}
        {step === "form" ? <FormStep {...props} next={next} finish={finish} /> : null}
        {step === "invite" ? <InviteStep {...props} next={next} /> : null}
      </div>
    </main>
  );
}

type StepProps = Props & { next: (skipped?: boolean) => void };

/** The team's name and website. The website's brand is read into a brand kit the first form wears. */
function TeamStep({ sb, session, ws, onNamed, next }: StepProps) {
  const guess = guessTeam(session.user.email ?? "");
  const [name, setName] = useState(ws.named === false ? guess.name : ws.name);
  const [site, setSite] = useState(guess.site);
  const [busy, setBusy] = useState<"" | "name" | "site">("");
  const [error, setError] = useState("");

  async function save() {
    const n = name.trim();
    if (!n) return setError("Enter your team's name.");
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
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div>
        <h1 className={big}>Set up your team</h1>
        <p className="mt-1 text-sm text-muted">Your forms and booking page use your website&apos;s logo and colors.</p>
      </div>
      <Field label="Team name">
        <Input className="h-11" value={name} onChange={(e) => setName(e.target.value)} placeholder="Acme" autoFocus maxLength={80} />
      </Field>
      <Field label="Website">
        <Input className="h-11" value={site} onChange={(e) => setSite(e.target.value)} placeholder="acme.com" inputMode="url" autoCapitalize="none" spellCheck={false} />
      </Field>
      <ErrorNote message={error} />
      <Button type="submit" className="h-11 w-full" disabled={!!busy} busy={!!busy}>
        {busy === "site" ? "Reading your site…" : busy ? "Saving…" : "Continue"}
      </Button>
    </form>
  );
}

/** Google Calendar or Outlook, so people only book free times. The sign-in comes back to this step. */
function CalendarStep({ sb, session, ws, next }: StepProps) {
  const accounts = useCalendarAccounts({ sb, session, ws });
  const [busy, setBusy] = useState("");
  const [error, setError] = useState(() => (typeof window === "undefined" ? "" : backError(new URLSearchParams(window.location.search).get("error"))));
  const connected = (accounts.data ?? []).filter((a) => a.provider !== "zoom" && a.status === "ok");

  async function connect(provider: string) {
    setBusy(provider);
    setError("");
    try {
      await connectCalendar(session, ws.id, provider);
    } catch (e) {
      setError(errorText(e));
      setBusy("");
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className={big}>Connect your calendar</h1>
        <p className="mt-1 text-sm text-muted">People only book times you&apos;re free.</p>
      </div>
      {connected.length ? (
        <div className="space-y-2">
          {connected.map((a) => {
            const p = CALENDARS.find((x) => x.id === a.provider);
            return (
              <div key={a.id} className="flex min-h-11 flex-wrap items-center gap-3 rounded-xl px-4 py-2 shadow-rest">
                {p ? <BrandLogo domain={p.domain} name={p.name} size={18} /> : null}
                <span className="min-w-0 flex-1 text-[13.5px] wrap-anywhere text-ink">{a.account_email}</span>
                <Badge tone="green">Connected</Badge>
              </div>
            );
          })}
          <Button className="mt-2 h-11 w-full" onClick={() => next()}>
            Continue
          </Button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {CALENDARS.map((p) => (
            <button key={p.id} type="button" className={`${pick} justify-center`} disabled={!!busy || accounts.data === null} onClick={() => void connect(p.id)}>
              {busy === p.id ? <Spinner /> : <BrandLogo domain={p.domain} name={p.name} size={18} />}
              {busy === p.id ? `Opening ${p.name}…` : p.connect}
            </button>
          ))}
        </div>
      )}
      <ErrorNote message={error} />
      {connected.length ? null : (
        <button type="button" className={quiet} onClick={() => next(true)}>
          Skip for now
        </button>
      )}
    </div>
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
function ToolsStep({ sb, session, ws, next }: StepProps) {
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
    <div className="space-y-5">
      <div>
        <h1 className={big}>Connect the tools your customers come through</h1>
        <p className="mt-1 text-sm text-muted">Pick every one you use. You connect them after setup.</p>
      </div>
      <div className="flex min-w-0 flex-col overflow-hidden rounded-xl bg-card shadow-rest">
        <div className="flex min-w-0 flex-col gap-3 border-b border-line p-3">
          <div className="flex min-w-0 flex-wrap gap-1.5" role="group" aria-label="Tool groups">
            {SETUP_GROUPS.map((g) => (
              <button key={g.id} type="button" aria-pressed={group === g.id} onClick={() => setGroup(g.id)} className={`press rounded-full px-3 py-1 text-[12.5px] focus-visible:shadow-focus ${group === g.id ? "bg-brand text-on-brand" : "bg-card text-body shadow-chip hover:bg-hover"}`}>
                {g.label}
              </button>
            ))}
          </div>
          <label className="relative flex min-w-0 items-center">
            <Search size={14} className="pointer-events-none absolute left-3 text-faint" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${SETUP_TOOLS.length} tools`} aria-label="Search tools" className="h-10 pl-8" />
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
                    <span className="text-[12.5px] text-muted">{GROUP_LABEL[t.group] ?? ""}</span>
                  </span>
                  <span aria-hidden="true" className={`flex size-5 shrink-0 items-center justify-center rounded-full ${on ? "bg-brand text-on-brand" : "shadow-chip"}`}>
                    {on ? <Check size={12} /> : null}
                  </span>
                </button>
              </li>
            );
          })}
          {shown.length ? null : <li className="px-4 py-6 text-center text-[13px] text-muted">No tools match.</li>}
        </ul>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5 text-[12.5px] text-muted">
          <span>{picked.length ? `${picked.length} picked` : "Pick as many as you use."}</span>
          <button type="button" className="font-medium text-ink underline-offset-2 hover:underline" onClick={() => setAsking(true)}>
            Don&apos;t see yours?
          </button>
        </div>
      </div>
      <ErrorNote message={error} />
      <Button className="h-11 w-full" disabled={busy || !picked.length} busy={busy} onClick={() => void save()}>
        {busy ? "Saving…" : "Continue"}
      </Button>
      <button type="button" className={quiet} disabled={busy} onClick={() => next(true)}>
        Skip for now
      </button>
      {asking ? <RequestApp session={session} wsId={ws.id} initial={q.trim()} onClose={() => setAsking(false)} /> : null}
    </div>
  );
}

type SetupDomain = { id: string; domain: string; status: string; records: Parameters<typeof Records>[0]["records"] };

/** Send from your own domain: the domain, then its DNS records once they're made. Checking happens in Settings › Sending too. */
function DomainStep({ sb, ws, next }: StepProps) {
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
    if (!domain) return setError("Enter a domain like yourdomain.com or mail.yourdomain.com.");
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

  return (
    <div className="space-y-5">
      <div>
        <h1 className={big}>Send from your own domain</h1>
        <p className="mt-1 text-sm text-muted">Email from your own domain reaches more inboxes.</p>
      </div>
      {d ? (
        <div className="space-y-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="font-mono text-[13px] font-medium wrap-anywhere text-ink">{d.domain}</span>
            <Badge tone={d.status === "verified" ? "green" : "gray"}>{d.status === "verified" ? "Verified" : "Waiting for records"}</Badge>
          </div>
          {d.records.length ? (
            <>
              <p className="text-sm text-muted">Add these records where your domain&apos;s DNS is kept.</p>
              <Records records={d.records} />
              <Button variant="ghost" disabled={checking} busy={checking} onClick={() => void check()}>
                {checking ? "Checking…" : "Check records"}
              </Button>
            </>
          ) : (
            <p className="flex items-center gap-2 text-sm text-muted">
              <Spinner /> Making your records…
            </p>
          )}
          <ErrorNote message={error} />
          <Button className="h-11 w-full" onClick={() => next()}>
            Continue
          </Button>
        </div>
      ) : (
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <Field label="Domain">
            <Input className="h-11" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="yourdomain.com" autoFocus autoCapitalize="none" spellCheck={false} inputMode="url" />
          </Field>
          <ErrorNote message={error} />
          <Button type="submit" className="h-11 w-full" disabled={busy || !typed.trim()} busy={busy}>
            {busy ? "Connecting…" : "Connect domain"}
          </Button>
        </form>
      )}
      {d ? null : (
        <button type="button" className={quiet} disabled={busy} onClick={() => next(true)}>
          I&apos;ll do this later
        </button>
      )}
    </div>
  );
}

/** A first form that books a meeting. The workspace's one meeting type is made from the matching template if it has none. */
function FormStep({ sb, session, ws, next, finish }: StepProps & { finish: (to?: [Route, string]) => void }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function make(f: (typeof FIRST_FORMS)[number]) {
    setBusy(f.id);
    setError("");
    try {
      const types = await retry(async () => must(await sb.from("meeting_types").select("id").eq("workspace_id", ws.id).limit(1)));
      if (!types?.length) {
        const t = meetingTemplate(f.meeting);
        if (t) {
          const me = session.user.id;
          await meetingsApi(session, ws.id, "types", { action: "save", id: null, type: { name: t.name, slug: t.slug, kind: t.kind, hosts: [{ user_id: me }], settings: templateSettings(t), secret: false, active: true, locked: [], owner_user_id: me } });
        }
      }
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
    <div className="space-y-5">
      <div>
        <h1 className={big}>Pick your first form</h1>
        <p className="mt-1 text-sm text-muted">It comes with a meeting people book when they send it.</p>
      </div>
      <div className="space-y-2.5">
        {FIRST_FORMS.map((f) => (
          <button key={f.id} type="button" className={pick} disabled={!!busy} onClick={() => void make(f)}>
            {busy === f.id ? <Spinner /> : null}
            <span className="min-w-0 flex-1">{busy === f.id ? "Making your form…" : f.label}</span>
          </button>
        ))}
      </div>
      <ErrorNote message={error} />
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <button type="button" className={quiet} disabled={!!busy} onClick={() => finish(["forms", "templates"])}>
          See all templates
        </button>
        <button type="button" className={quiet} disabled={!!busy} onClick={() => finish(["forms", "new"])}>
          Start blank
        </button>
      </div>
    </div>
  );
}

/** Teammates by email; each gets an invite to this workspace. */
function InviteStep({ sb, session, ws, next }: StepProps) {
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
      return setError(`Couldn't invite ${failed.join(", ")}. ${errorText(why)}`);
    }
    next();
  }

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <div>
        <h1 className={big}>Invite your team</h1>
        <p className="mt-1 text-sm text-muted">They get an email to join {ws.name}.</p>
      </div>
      <Field label="Emails">
        <Input className="h-11" value={text} onChange={(e) => setText(e.target.value)} placeholder="sam@acme.com, lee@acme.com" autoFocus autoCapitalize="none" spellCheck={false} />
      </Field>
      {sent.length ? (
        <p className="flex flex-wrap items-center gap-1.5 text-sm text-muted">
          <Check size={14} />
          <span className="wrap-anywhere">Invited {sent.join(", ")}</span>
        </p>
      ) : null}
      <ErrorNote message={error} />
      <Button type="submit" className="h-11 w-full" disabled={busy} busy={busy}>
        {busy ? "Sending…" : "Send invites"}
      </Button>
      <button type="button" className={quiet} disabled={busy} onClick={() => next(true)}>
        Skip for now
      </button>
    </form>
  );
}
