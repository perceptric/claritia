"use client";

// Setting up a complete workflow (docs/b2b-workflows.md): /emails/automations/new?use=<key>. Three steps, the same for
// every one: the style, with its form and emails beside it as they will be; the team's own calendar, on the form's
// thank-you beside it; and who receives the leads, with the days beside it. Creating it makes the form and the
// workflow, both drafts, and opens the workflow on its checklist (Checklist.tsx).

import { useEffect, useMemo, useRef, useState } from "react";
import { templateById } from "@/lib/forms/gallery/catalog";
import { B2B_THEMES, themeById, type Theme } from "@/lib/forms/gallery/themes";
import { CALENDAR_CSS, calendarName, drawCalendars, readCalendar, reportsBooking } from "@/lib/studio/calendar";
import { styleCssById } from "@/lib/studio/styleCss";
import { templateDraft } from "@/lib/studio/templatePage";
import { moments, type Recipe } from "@/lib/workflows/recipes";
import { recipeEmail } from "@/lib/workflows/recipes/make";
import { withFooter } from "@/lib/workflows/stepEmails";
import { Ban, Bell, Branch, Check, FormIcon, Mail, User } from "../../Icons";
import { BoxIcon, FieldName } from "../fieldIcons";
import { brandHtml, useTemplateBrand, type TemplateBrand } from "../emails/templates/brand";
import { FormPreview } from "../forms/shared";
import { Select } from "../Select";
import { formsChanged, useBrandKits } from "../templates/formParts";
import { Button, ErrorNote, errorText, Input, invalidate, postJson, useQuery, type ViewProps } from "../ui";
import { Choice, SELECT, Wizard } from "../Wizard";
import { loadNames } from "./data";

const OWN = "own";
/** Styles shown before All styles: three rows, so Continue is in view. */
const FIRST_STYLES = 9;

/** A style as a small email: its band, its words and its button. */
function StyleCard({ theme, on, onPick }: { theme: Theme; on: boolean; onPick: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onPick} className={`press flex min-w-0 flex-col gap-2 rounded-xl p-2 text-left transition-shadow duration-[var(--duration-quick)] ${on ? "bg-paper shadow-field-focus" : "shadow-outline hover:bg-hover"}`}>
      <span aria-hidden="true" className="flex h-14 w-full flex-col overflow-hidden rounded-lg px-2.5 pt-2" style={{ background: theme.soft }}>
        <span className="flex min-h-0 flex-1 flex-col gap-1 rounded-t-md bg-white px-2 pt-2">
          <i className="h-1.5 w-3/4 rounded-full" style={{ background: theme.text }} />
          <i className="h-1 w-1/2 rounded-full" style={{ background: theme.faint }} />
          <i className="mt-1 h-2.5 w-2/5 rounded-[3px]" style={{ background: theme.accent }} />
        </span>
      </span>
      <span className="flex min-w-0 items-center justify-between gap-1 px-0.5">
        <span className="min-w-0 text-[13px] font-medium break-words text-ink">{theme.name}</span>
        {on ? <Check size={13} className="shrink-0 text-ink" /> : null}
      </span>
    </button>
  );
}

/** How wide an email is drawn: on a computer, so it looks the same however narrow the stage is. */
const MAIL_WIDTH = 640;
const FIRST_HEIGHT = 900;

/** One email as it arrives on a computer, scaled to the room there is and as tall as it is. */
function ScaledMail({ html, title }: { html: string; title: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [height, setHeight] = useState(FIRST_HEIGHT);
  useEffect(() => {
    if (!box.current) return;
    const watch = new ResizeObserver(([e]) => e && setScale(Math.min(1, e.contentRect.width / MAIL_WIDTH)));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  // No scripts run in it; same-origin only lets its height be read.
  return (
    <div ref={box} className="w-full overflow-hidden" style={{ height: height * scale }}>
      <iframe
        title={title}
        srcDoc={html}
        sandbox="allow-same-origin"
        tabIndex={-1}
        onLoad={(e) => setHeight(e.currentTarget.contentDocument?.body?.scrollHeight || FIRST_HEIGHT)}
        className="pointer-events-none block origin-top-left border-0 bg-white"
        style={{ width: MAIL_WIDTH, height, transform: `scale(${scale})` }}
      />
    </div>
  );
}

/** The team's calendar under the thank-you, as a visitor meets it. It shows and takes no clicks. */
function CalendarFrame({ url }: { url: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => void (box.current && drawCalendars(box.current, {}, true)), [url]);
  return (
    <div ref={box} className="px-6 pb-6">
      <style>{CALENDAR_CSS}</style>
      <div data-cl-calendar={url} suppressHydrationWarning />
    </div>
  );
}

/** The form and every email, one at a time, exactly as they'll be made. */
function MadeStage({ recipe, style, brand, form, logo }: { recipe: Recipe; style: string | null; brand: TemplateBrand | null; form: ReturnType<typeof templateDraft>; logo: string | null }) {
  const [at, setAt] = useState(0);
  const mail = at ? recipe.emails[at - 1] : undefined;
  const html = useMemo(() => (mail && brand ? brandHtml(withFooter(recipeEmail(mail, style, "").doc), brand) : ""), [mail, style, brand]);
  return (
    <div className="flex h-full min-w-0 flex-1 flex-col gap-3 p-4">
      <div role="tablist" aria-label="Preview" className="flex flex-wrap justify-center gap-1.5">
        {["Form", ...recipe.emails.map((_, i) => `Email ${i + 1}`)].map((label, i) => (
          <button key={label} type="button" role="tab" aria-selected={at === i} onClick={() => setAt(i)} className={`press inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium ${at === i ? "bg-ink text-card" : "bg-card text-body shadow-chip hover:text-ink"}`}>
            {i ? <Mail size={13} /> : <FormIcon size={13} />}
            {label}
          </button>
        ))}
      </div>
      {mail ? <p className="text-center text-[13px] font-medium break-words text-body">{mail.subject}</p> : null}
      <div className="keep-light mx-auto min-h-0 w-full max-w-[640px] flex-1 overflow-y-auto rounded-[12px] bg-white shadow-rest [scrollbar-width:thin]">
        {mail ? html ? <ScaledMail key={mail.key} title={mail.subject} html={html} /> : null : <FormPreview key={style ?? OWN} form={form} logo={logo} />}
      </div>
    </div>
  );
}

/** What happens after the form, day by day. */
function PlanPicture({ recipe, to, calendar }: { recipe: Recipe; to: string | null; calendar: boolean }) {
  const rows = moments(recipe);
  return (
    <div className="m-auto flex w-[min(420px,88%)] flex-col gap-1 rounded-2xl bg-card p-5 shadow-hover">
      <PlanRow icon={<FormIcon size={16} />} day="Day 0" label="Form submitted" />
      {rows.map((m, i) => (
        <PlanRow key={`${m.kind}${i}`} at={i + 1} icon={m.kind === "mail" ? <Mail size={16} /> : <Bell size={16} />} day={`Day ${m.day}`} label={m.kind === "alert" ? (to ? `Lead alert to ${to}` : m.label) : m.label} />
      ))}
      <PlanRow at={rows.length + 1} icon={<Ban size={16} />} day="Any day" label={calendar ? "Ends when a meeting is booked" : "Ends when you stop the follow-ups"} last />
    </div>
  );
}
function PlanRow({ icon, day, label, at = 0, last = false }: { icon: React.ReactNode; day: string; label: string; at?: number; last?: boolean }) {
  return (
    <div className="anim-rise-sm relative flex min-w-0 items-start gap-3 pb-3" style={{ animationDelay: `${at * 70}ms` }}>
      {last ? null : <span aria-hidden="true" className="absolute top-9 bottom-0 left-[17px] w-px bg-line" />}
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-chip text-body">{icon}</span>
      <span className="flex min-w-0 flex-1 flex-col pt-0.5">
        <span className="text-[12px] text-muted">{day}</span>
        <span className="text-[14px] font-medium break-words text-ink">{label}</span>
      </span>
    </div>
  );
}

export function RecipeSetup({ recipe, start, folder, sb, ws, session, me, navigate, onClose }: Pick<ViewProps, "sb" | "ws" | "session" | "navigate"> & { recipe: Recipe; /** Another style than its own, from the address. */ start: string | null; folder: string | null; /** The person setting it up: the first choice for the leads. */ me: string; onClose: () => void }) {
  const brand = useTemplateBrand(sb, ws.id, ws.name);
  const kits = useBrandKits(sb, ws.id);
  const [step, setStep] = useState(1);
  const [look, setLook] = useState<string>(start ?? recipe.style);
  const [pasted, setPasted] = useState("");
  const [lead, setLead] = useState(me);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const people = useQuery(`workflow_names:${ws.id}:people`, async () => (await loadNames(sb, ws.id)).members);
  // Routing rules can only choose an owner once they're live.
  const rules = useQuery(`router_live:${ws.id}`, async () => !!(await sb.from("routers").select("live_version").eq("workspace_id", ws.id).maybeSingle()).data?.live_version);

  // The workflow's own style first. A style picked elsewhere shows with the first ones.
  const [all, setAll] = useState(false);
  const styles = useMemo(() => {
    const first = [...new Set([recipe.style, start ?? recipe.style])];
    const list = [...first.map(themeById), ...B2B_THEMES.filter((t) => !first.includes(t.id))];
    return all ? list : list.slice(0, FIRST_STYLES);
  }, [recipe.style, start, all]);

  const own = look === OWN;
  const style = own ? null : look;
  const kit = brand?.kit ?? null;
  const css = own ? (kits.find((k) => k.id === kit?.id)?.studio_css ?? "") : styleCssById(look);
  const form = useMemo(() => templateDraft(templateById(recipe.form)!, css), [recipe.form, css]);
  const calendar = useMemo(() => readCalendar(pasted), [pasted]);
  const booked = !!calendar && "calendar" in calendar && reportsBooking(calendar.calendar);
  const who = lead === "rules" ? "the lead owner" : (people.data?.find((p) => p.id === lead)?.name ?? null);

  const create = async () => {
    setBusy(true);
    setError("");
    try {
      const r = await postJson<{ id: string }>(session, "/api/workflows/recipe", { workspaceId: ws.id, recipe: recipe.key, style, ...(own && kit ? { kitId: kit.id } : {}), calendar: pasted, lead, folder });
      formsChanged(ws.id);
      invalidate(`workflow_names:${ws.id}`);
      navigate("workflows", r.id);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  const same = { name: "New workflow", about: recipe.name, step, of: 3, onClose: () => !busy && onClose(), routed: true };
  const note = <ErrorNote message={error} className="mt-4" />;

  if (step === 1)
    return (
      <Wizard {...same} title="Style" sub="The form and every email share one design." stageLive size="lg" stage={<MadeStage recipe={recipe} style={style} brand={brand} form={form} logo={own ? (kit?.logo_url ?? null) : null} />} footer={<Button onClick={() => setStep(2)}>Continue</Button>}>
        <div role="radiogroup" aria-label="Style" className="grid grid-cols-2 gap-2.5 @[520px]:grid-cols-3">
          {kit ? (
            <button type="button" role="radio" aria-checked={own} onClick={() => setLook(OWN)} className={`press col-span-full flex min-h-14 items-center gap-3 rounded-xl px-4 text-left ${own ? "bg-paper shadow-field-focus" : "shadow-outline hover:bg-hover"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- their logo, from any address */}
              {kit.logo_url ? <img src={kit.logo_url} alt="" className="h-6 max-w-24 object-contain" /> : null}
              <span className="min-w-0 flex-1 text-[14px] font-medium break-words text-ink">Your brand</span>
              {own ? <Check size={14} className="shrink-0 text-ink" /> : null}
            </button>
          ) : null}
          {styles.map((t) => (
            <StyleCard key={t.id} theme={t} on={look === t.id} onPick={() => setLook(t.id)} />
          ))}
        </div>
        {all ? null : (
          <Button variant="ghost" size="sm" className="mt-3" onClick={() => setAll(true)}>
            {`All ${B2B_THEMES.length} styles`}
          </Button>
        )}
      </Wizard>
    );

  if (step === 2)
    return (
      <Wizard
        {...same}
        title="Booking calendar"
        sub="Appears after the form, and behind every button in the emails."
        onBack={() => setStep(1)}
        stage={
          <div className="flex min-w-0 flex-1 flex-col p-4">
            <div className="keep-light mx-auto min-h-0 w-full max-w-[640px] flex-1 overflow-hidden rounded-[12px] bg-white shadow-rest">
              <FormPreview form={form} logo={own ? (kit?.logo_url ?? null) : null} done />
              {calendar && "calendar" in calendar ? <CalendarFrame key={calendar.calendar} url={calendar.calendar} /> : null}
            </div>
          </div>
        }
        footer={
          <>
            <Button onClick={() => setStep(3)} disabled={!!pasted.trim() && !calendar}>
              {pasted.trim() ? "Continue" : "Add later"}
            </Button>
          </>
        }
      >
        <label className="flex flex-col gap-1.5">
          <FieldName>Calendar link</FieldName>
          <BoxIcon label="Calendar link">
            <Input value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="https://calendly.com/yourcompany/demo" aria-label="Calendar link or embed code" className="h-11 w-full pl-10" autoFocus />
          </BoxIcon>
        </label>
        <div className="mt-3 min-h-10 text-[13px] text-muted" role="status">
          {!pasted.trim() ? (
            "Calendly, Cal.com, HubSpot, Google Calendar and others. A link or an embed code."
          ) : !calendar ? (
            "Enter a calendar link or embed code."
          ) : booked ? (
            <span className="anim-rise-sm flex items-start gap-2 text-ink">
              <Check size={14} className="mt-0.5 shrink-0" />
              {`${calendarName((calendar as { calendar: string }).calendar)}: follow-ups end automatically when a meeting is booked.`}
            </span>
          ) : (
            `${"calendar" in calendar ? calendar.name : "This calendar"} doesn't report bookings. End the follow-ups from the lead alert or the contact.`
          )}
        </div>
      </Wizard>
    );

  return (
    <Wizard
      {...same}
      title="Lead owner"
      sub="Receives an alert for every new lead."
      onBack={() => setStep(2)}
      stage={<PlanPicture recipe={recipe} to={who} calendar={booked} />}
      footer={
        <Button onClick={() => void create()} busy={busy}>
          {busy ? "Creating…" : "Create workflow"}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        {rules.data ? (
          <div role="radiogroup" aria-label="Lead owner" className="flex flex-col gap-2.5">
            <Choice on={lead !== "rules"} onPick={() => setLead(lead === "rules" ? me : lead)} icon={<User size={18} />} title="Team member" sub="One person receives every lead" />
            <Choice on={lead === "rules"} onPick={() => setLead("rules")} icon={<Branch size={18} />} title="Routing rules" sub="Your rules assign each lead, and emails are sent from its owner" />
          </div>
        ) : null}
        {lead === "rules" ? null : (
          <Select<string> ariaLabel="Team member" className={SELECT} value={lead} options={(people.data ?? []).map((p) => ({ value: p.id, label: p.name, hint: p.email }))} onChange={setLead} />
        )}
      </div>
      {note}
    </Wizard>
  );
}
