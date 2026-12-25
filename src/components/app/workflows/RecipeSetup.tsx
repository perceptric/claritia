"use client";

// Setting up a complete workflow (docs/b2b-workflows.md): /emails/automations/new?use=<key>. The same steps for every
// one: the style, with its forms and emails beside it as they will be; what starts it, when there's more than one way;
// the team's own calendar (and product), on the thank-you or the email that opens it; and who receives the alerts, with
// the days beside it. Creating it makes the forms, the list and the workflow, all drafts, and opens the workflow on its
// checklist (Checklist.tsx).

import { useEffect, useMemo, useRef, useState } from "react";
import { templateById } from "@/lib/forms/gallery/catalog";
import { B2B_THEMES, themeById, type Theme } from "@/lib/forms/gallery/themes";
import { CALENDAR_CSS, calendarName, drawCalendars, readCalendar, reportsBooking, wantsCalendar } from "@/lib/studio/calendar";
import { styleCssById } from "@/lib/studio/styleCss";
import { templateDraft } from "@/lib/studio/templatePage";
import { asksProduct, moments, readLink, startsOf, startWords, type Recipe, type Start } from "@/lib/workflows/recipes";
import { recipeEmail } from "@/lib/workflows/recipes/make";
import { withFooter } from "@/lib/workflows/stepEmails";
import { Ban, Bell, Branch, Check, Code, FormIcon, ListIcon, Mail, User } from "../../Icons";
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

type Draft = ReturnType<typeof templateDraft>;
const PAGE = "keep-light mx-auto min-h-0 w-full max-w-[640px] flex-1 rounded-[12px] bg-white shadow-rest";

/** The emails' own addresses are filled in when they're made, so none is needed to draw one. */
const NO_LINKS = { calendar: "" };
function MailPage({ mail, style, brand }: { mail: Recipe["emails"][number]; style: string | null; brand: TemplateBrand | null }) {
  const html = useMemo(() => (brand ? brandHtml(withFooter(recipeEmail(mail, style, NO_LINKS).doc), brand) : ""), [mail, style, brand]);
  return (
    <>
      <p className="text-center text-[13px] font-medium break-words text-body">{mail.subject}</p>
      <div className={`${PAGE} overflow-y-auto [scrollbar-width:thin]`}>{html ? <ScaledMail key={mail.key} title={mail.subject} html={html} /> : null}</div>
    </>
  );
}

/** Its forms and every email, one at a time, exactly as they'll be made. */
function MadeStage({ recipe, style, brand, start, linked, logo }: { recipe: Recipe; style: string | null; brand: TemplateBrand | null; start: Draft | null; linked: Draft | null; logo: string | null }) {
  const pages = [
    ...(start ? [{ label: "Form", form: start }] : []),
    ...recipe.emails.map((mail, i) => ({ label: `Email ${i + 1}`, mail })),
    ...(linked ? [{ label: templateById(recipe.linked!)!.name, form: linked }] : []),
  ];
  const [at, setAt] = useState(0);
  const page = pages[at] ?? pages[0]!;
  return (
    <div className="flex h-full min-w-0 flex-1 flex-col gap-3 p-4">
      <div role="tablist" aria-label="Preview" className="flex flex-wrap justify-center gap-1.5">
        {pages.map((p, i) => (
          <button key={p.label} type="button" role="tab" aria-selected={at === i} onClick={() => setAt(i)} className={`press inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium ${at === i ? "bg-card text-ink shadow-chip" : "text-body hover:text-ink"}`}>
            {"mail" in p ? <Mail size={13} /> : <FormIcon size={13} />}
            {p.label}
          </button>
        ))}
      </div>
      {"mail" in page ? (
        <MailPage mail={page.mail} style={style} brand={brand} />
      ) : (
        <div className={`${PAGE} overflow-y-auto [scrollbar-width:thin]`}>
          <FormPreview key={`${style ?? OWN}${page.label}`} form={page.form} logo={logo} />
        </div>
      )}
    </div>
  );
}

const START_ICON = { form: FormIcon, list: ListIcon, event: Code } as const;
/** What ends it before its last email. `reports`: the calendar says when someone booked. */
const endWords = (r: Recipe, reports: boolean) => (r.stops.includes("paid") ? "Ends on a Stripe payment" : r.stops.includes("booked") && reports ? "Ends when a meeting is booked" : "Ends when you stop the follow-ups");

/** What happens after the start, day by day. */
function PlanPicture({ recipe, start, to, calendar }: { recipe: Recipe; start: Start; to: string | null; calendar: boolean }) {
  const rows = moments(recipe);
  const Icon = START_ICON[start.kind];
  return (
    <div className="m-auto flex w-[min(420px,88%)] flex-col gap-1 rounded-2xl bg-card p-5 shadow-hover">
      <PlanRow icon={<Icon size={16} />} day="Day 0" label={startWords(start)} />
      {rows.map((m, i) => (
        <PlanRow key={`${m.kind}${i}`} at={i + 1} icon={m.kind === "mail" ? <Mail size={16} /> : <Bell size={16} />} day={`Day ${m.day}`} label={m.kind === "alert" ? (to ? `${m.label} to ${to}` : m.label) : m.label} />
      ))}
      <PlanRow at={rows.length + 1} icon={<Ban size={16} />} day="Any day" label={endWords(recipe, calendar)} last />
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

type Stage = "style" | "start" | "links" | "owner";

export function RecipeSetup({ recipe, start: asked, folder, sb, ws, session, me, navigate, onClose }: Pick<ViewProps, "sb" | "ws" | "session" | "navigate"> & { recipe: Recipe; /** Another style than its own, from the address. */ start: string | null; folder: string | null; /** The person setting it up: the first choice for the alerts. */ me: string; onClose: () => void }) {
  const brand = useTemplateBrand(sb, ws.id, ws.name);
  const kits = useBrandKits(sb, ws.id);
  const starts = startsOf(recipe);
  const stages: Stage[] = ["style", ...(starts.length > 1 ? (["start"] as const) : []), "links", "owner"];
  const [step, setStep] = useState(1);
  const stage = stages[step - 1]!;
  const [look, setLook] = useState<string>(asked ?? recipe.style);
  const [startKind, setStartKind] = useState(starts[0]!.kind);
  const start = starts.find((s) => s.kind === startKind)!;
  const [pasted, setPasted] = useState("");
  const [product, setProduct] = useState("");
  const [lead, setLead] = useState(me);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const people = useQuery(`workflow_names:${ws.id}:people`, async () => (await loadNames(sb, ws.id)).members);
  // Routing rules can only choose an owner once they're live. A client has an owner already.
  const rules = useQuery(`router_live:${ws.id}`, async () => !!(await sb.from("routers").select("live_version").eq("workspace_id", ws.id).maybeSingle()).data?.live_version);

  // The workflow's own style first. A style picked elsewhere shows with the first ones.
  const [all, setAll] = useState(false);
  const styles = useMemo(() => {
    const first = [...new Set([recipe.style, asked ?? recipe.style])];
    const list = [...first.map(themeById), ...B2B_THEMES.filter((t) => !first.includes(t.id))];
    return all ? list : list.slice(0, FIRST_STYLES);
  }, [recipe.style, asked, all]);

  const own = look === OWN;
  const style = own ? null : look;
  const kit = brand?.kit ?? null;
  const logo = own ? (kit?.logo_url ?? null) : null;
  const css = own ? (kits.find((k) => k.id === kit?.id)?.studio_css ?? "") : styleCssById(look);
  const [form, linked] = useMemo(() => [recipe.form, recipe.linked].map((id) => (id ? templateDraft(templateById(id)!, css) : null)), [recipe.form, recipe.linked, css]) as [Draft | null, Draft | null];
  // The form whose thank-you shows the calendar; without one, the first email that opens it.
  const thanks = [form, linked].find((f) => f && wantsCalendar(f.page?.html ?? "")) ?? null;
  const opener = recipe.emails.find((e) => !e.to)!;
  const calendar = useMemo(() => readCalendar(pasted), [pasted]);
  const booked = !!calendar && "calendar" in calendar && reportsBooking(calendar.calendar);
  const needsProduct = asksProduct(recipe);
  const who = lead === "rules" ? "the lead owner" : (people.data?.find((p) => p.id === lead)?.name ?? null);

  const create = async () => {
    setBusy(true);
    setError("");
    try {
      const r = await postJson<{ id: string }>(session, "/api/workflows/recipe", { workspaceId: ws.id, recipe: recipe.key, style, ...(own && kit ? { kitId: kit.id } : {}), start: start.kind, calendar: pasted, product, lead, folder });
      formsChanged(ws.id);
      invalidate(`workflow_names:${ws.id}`);
      navigate("workflows", r.id);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  const same = { name: "New workflow", about: recipe.name, step, of: stages.length, onClose: () => !busy && onClose(), routed: true, ...(step > 1 ? { onBack: () => setStep(step - 1) } : {}) };
  const next = () => setStep(step + 1);

  if (stage === "style")
    return (
      <Wizard {...same} title="Style" sub={recipe.form ? "The form and every email share one design." : linked ? "Every email and its form share one design." : "Every email shares one design."} stageLive size="lg" stage={<MadeStage recipe={recipe} style={style} brand={brand} start={form} linked={linked} logo={logo} />} footer={<Button onClick={next}>Continue</Button>}>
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

  if (stage === "start")
    return (
      <Wizard {...same} title="Start" sub="What starts the workflow for a contact." stage={<PlanPicture recipe={recipe} start={start} to={null} calendar={false} />} footer={<Button onClick={next}>Continue</Button>}>
        <div role="radiogroup" aria-label="Start" className="flex flex-col gap-2.5">
          {starts.map((s) =>
            s.kind === "list" ? (
              <Choice key={s.kind} on={start === s} onPick={() => setStartKind(s.kind)} icon={<ListIcon size={18} />} title="Contact list" sub={`Each contact you add to ${s.name}`} />
            ) : s.kind === "event" ? (
              <Choice key={s.kind} on={start === s} onPick={() => setStartKind(s.kind)} icon={<Code size={18} />} title="API event" sub={`Your own system sends ${s.name}`} />
            ) : null,
          )}
        </div>
      </Wizard>
    );

  if (stage === "links")
    return (
      <Wizard
        {...same}
        title={needsProduct ? "Product and calendar" : "Booking calendar"}
        sub={thanks === form && form ? "Appears after the form, and behind every button in the emails." : "Behind the buttons in the emails."}
        stage={
          <div className="flex min-w-0 flex-1 flex-col gap-3 p-4">
            {thanks && thanks === form ? (
              <div className={`${PAGE} overflow-hidden`}>
                <FormPreview form={thanks} logo={logo} done />
                {calendar && "calendar" in calendar ? <CalendarFrame key={calendar.calendar} url={calendar.calendar} /> : null}
              </div>
            ) : (
              <MailPage mail={opener} style={style} brand={brand} />
            )}
          </div>
        }
        footer={
          <Button onClick={next} disabled={(!!pasted.trim() && !calendar) || (needsProduct && !readLink(product))}>
            {pasted.trim() || needsProduct ? "Continue" : "Add later"}
          </Button>
        }
      >
        {needsProduct ? (
          <label className="mb-5 flex flex-col gap-1.5">
            <FieldName>Product link</FieldName>
            <BoxIcon label="Product link">
              <Input value={product} onChange={(e) => setProduct(e.target.value)} placeholder="https://app.yourcompany.com" aria-label="Product link" className="h-11 w-full pl-10" autoFocus />
            </BoxIcon>
            <span className="text-[13px] text-muted">{recipe.productHint ?? "Where your customers sign in."}</span>
          </label>
        ) : null}
        <label className="flex flex-col gap-1.5">
          <FieldName>Calendar link</FieldName>
          <BoxIcon label="Calendar link">
            <Input value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="https://calendly.com/yourcompany/demo" aria-label="Calendar link or embed code" className="h-11 w-full pl-10" autoFocus={!needsProduct} />
          </BoxIcon>
        </label>
        <div className="mt-3 min-h-10 text-[13px] text-muted" role="status">
          {!pasted.trim() ? (
            "Calendly, Cal.com, HubSpot, Google Calendar and others. A link or an embed code."
          ) : !calendar ? (
            "Enter a calendar link or embed code."
          ) : !recipe.stops.includes("booked") || booked ? (
            <span className="anim-rise-sm flex items-start gap-2 text-ink">
              <Check size={14} className="mt-0.5 shrink-0" />
              {`${"calendar" in calendar ? calendarName(calendar.calendar) : "Your calendar"}: ${recipe.stops.includes("booked") ? "follow-ups end automatically when a meeting is booked." : "the emails continue after a meeting is booked."}`}
            </span>
          ) : (
            `${"calendar" in calendar ? calendar.name : "This calendar"} doesn't report bookings. End the follow-ups from the contact.`
          )}
        </div>
      </Wizard>
    );

  const title = recipe.clients ? "Account owner" : "Lead owner";
  return (
    <Wizard
      {...same}
      title={title}
      sub={recipe.clients ? "Receives every alert." : "Receives an alert for every new lead."}
      stage={<PlanPicture recipe={recipe} start={start} to={who} calendar={booked} />}
      footer={
        <Button onClick={() => void create()} busy={busy}>
          {busy ? "Creating…" : "Create workflow"}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        {rules.data && !recipe.clients ? (
          <div role="radiogroup" aria-label={title} className="flex flex-col gap-2.5">
            <Choice on={lead !== "rules"} onPick={() => setLead(lead === "rules" ? me : lead)} icon={<User size={18} />} title="Team member" sub="One person receives every lead" />
            <Choice on={lead === "rules"} onPick={() => setLead("rules")} icon={<Branch size={18} />} title="Routing rules" sub="Your rules assign each lead, and emails are sent from its owner" />
          </div>
        ) : null}
        {lead === "rules" ? null : (
          <Select<string> ariaLabel="Team member" className={SELECT} value={lead} options={(people.data ?? []).map((p) => ({ value: p.id, label: p.name, hint: p.email }))} onChange={setLead} />
        )}
      </div>
      <ErrorNote message={error} className="mt-4" />
    </Wizard>
  );
}
