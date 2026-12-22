"use client";

// The email template gallery (docs/email-templates-plan.md, "In the app"): every template in the person's own brand,
// with a search and the Use case and Industry menus. It's a page of its own (Wizard.tsx), and so is a card's preview: the
// email on a computer, a phone and in dark mode, beside what it's for.
// Use template has Tia put it in the business's words (/api/email/template) and hands the email back; the caller makes
// the draft or fills the step. When Tia can't, the sample can be used as it is. Nothing here sends.

import type { Session } from "@supabase/supabase-js";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type { EmailDoc } from "@/lib/design/email/doc";
import { EMAIL_TEMPLATES, emailTemplateBySlug } from "@/lib/design/email/gallery/catalog";
import { browse, industryLabel, menuChoices, NO_PICKS, caseLabel, type EmailPicks } from "@/lib/design/email/gallery/filter";
import { templateDoc } from "@/lib/design/email/gallery/kit";
import type { EmailTemplate, UseCaseId } from "@/lib/design/email/gallery/types";
import { sampleDoc } from "@/lib/design/email/gallery/words";
import type { Industry } from "@/lib/forms/gallery/types";
import { Search, Sparkle } from "../../../Icons";
import { Select } from "../../Select";
import { Button, Empty, ErrorNote, errorText, Field, postJson, Segmented } from "../../ui";
import { Wizard } from "../../Wizard";
import { brandHtml, type TemplateBrand } from "./brand";
import { TemplateCard } from "./TemplateCards";

/** A template turned into an email, ready to save. */
export type MadeEmail = { name: string; subject: string; preheader: string; doc: EmailDoc };

type Props = {
  session: Session;
  ws: string;
  brand: TemplateBrand | null;
  /** The template to open on, by its slug; the whole gallery when left out or unknown. */
  start?: string | null;
  /** Makes the draft or fills the step; the gallery stays, with the error, when it fails. */
  onMade: (e: MadeEmail) => Promise<void> | void;
  /** To the page it was opened from; without it Back leaves. */
  onBack?: () => void;
  /** Has an address of its own. */
  routed?: boolean;
  onClose: () => void;
};

export function TemplateGallery({ session, ws, brand, start = null, onMade, onBack, routed = false, onClose }: Props) {
  const [picks, setPicks] = useState<EmailPicks>(NO_PICKS);
  const [text, setText] = useState("");
  const [open, setOpen] = useState<EmailTemplate | null>(() => emailTemplateBySlug(start ?? "") ?? null);
  // The list stays under a preview opened from it, so it keeps its place. A preview opened first has none under it.
  const [listed, setListed] = useState(!open);
  const list = useMemo(() => browse(picks, text), [picks, text]);
  const toList = () => (setListed(true), setOpen(null));
  return (
    <>
      {listed ? (
        <Wizard name="Email templates" label="Email templates" title="Choose a template" size="full" stage={false} routed={routed} onBack={onBack} onClose={onClose}>
          <Filters picks={picks} setPicks={setPicks} text={text} setText={setText} />
          <p className="pt-5 pb-2.5 text-[12.5px] text-muted tabular-nums" role="status">{list.length === 1 ? "1 template" : `${list.length} templates`}</p>
          {list.length ? (
            <div className="grid gap-3.5 @[520px]:grid-cols-2 @[720px]:grid-cols-3 @[1000px]:grid-cols-4">
              {list.map((t) => (
                <TemplateCard key={t.slug} t={t} brand={brand} onPick={() => setOpen(t)} />
              ))}
            </div>
          ) : (
            <Empty drawing="nomatch" title="No matches">
              <Button variant="ghost" onClick={() => (setPicks(NO_PICKS), setText(""))}>
                Clear
              </Button>
            </Empty>
          )}
        </Wizard>
      ) : null}
      {open ? <Preview key={open.slug} t={open} brand={brand} session={session} ws={ws} onMade={onMade} routed={routed} onBack={listed ? toList : (onBack ?? onClose)} onAll={listed ? undefined : toList} onClose={onClose} /> : null}
    </>
  );
}

const MENU = "press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-sm bg-card px-3 text-[13px] text-body shadow-outline hover:text-ink";

function Filters({ picks, setPicks, text, setText }: { picks: EmailPicks; setPicks: (p: EmailPicks) => void; text: string; setText: (s: string) => void }) {
  const choices = useMemo(() => menuChoices(picks, text), [picks, text]);
  const shown = (label: string, n: number) => (
    <span className="inline-flex items-center gap-1.5">
      {label}
      {n ? <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brand px-[5px] text-[11px] text-on-brand tabular-nums">{n}</span> : null}
    </span>
  );
  const withCount = <T extends string>(xs: { value: T; label: string; count: number }[]) => xs.map((x) => ({ value: x.value, label: `${x.label} (${x.count})` }));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex h-9 min-w-[200px] flex-1 items-center gap-2 rounded-md bg-card px-3 text-muted shadow-input">
        <Search size={14} />
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Search ${EMAIL_TEMPLATES.length} templates`} aria-label="Search email templates" className="h-full! min-w-0 flex-1 bg-transparent px-0! text-[13px] text-ink outline-none placeholder:text-muted" />
      </label>
      <Select<UseCaseId> value={"" as UseCaseId} options={withCount(choices.useCase)} onChange={() => {}} many={{ values: picks.useCase, onChange: (useCase) => setPicks({ ...picks, useCase }) }} ariaLabel="Use case" down menuWidth={240} className={MENU} shown={shown("Use case", picks.useCase.length)} />
      <Select<Industry> value={"" as Industry} options={withCount(choices.industry)} onChange={() => {}} many={{ values: picks.industry, onChange: (industry) => setPicks({ ...picks, industry }) }} ariaLabel="Industry" down align="right" menuWidth={270} className={MENU} shown={shown("Industry", picks.industry.length)} />
      {picks.useCase.length || picks.industry.length ? (
        <Button variant="plain" size="sm" onClick={() => setPicks(NO_PICKS)}>
          Clear
        </Button>
      ) : null}
    </div>
  );
}

type Device = "desktop" | "phone";
type Mode = "light" | "dark";
const WIDTH: Record<Device, number> = { desktop: 640, phone: 390 };

/** The email at its own width, made smaller where there's less room, on a computer or a phone, light or dark. */
function EmailPicture({ t, brand }: { t: EmailTemplate; brand: TemplateBrand | null }) {
  const [device, setDevice] = useState<Device>("desktop");
  const [mode, setMode] = useState<Mode>("light");
  const [room, setRoom] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = new ResizeObserver(() => setRoom(el.clientWidth));
    fit.observe(el);
    return () => fit.disconnect();
  }, []);
  const html = useMemo(() => (brand && room ? brandHtml(templateDoc(t), brand, mode === "dark") : ""), [t, brand, mode, room]);
  const scale = Math.min(1, room / WIDTH[device]);
  return (
    <div className="flex h-full min-w-0 flex-1 flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Segmented<Device> label="Screen" size="sm" value={device} onChange={setDevice} options={[{ value: "desktop", label: "Desktop" }, { value: "phone", label: "Phone" }]} />
        <Segmented<Mode> label="Light or dark" size="sm" value={mode} onChange={setMode} options={[{ value: "light", label: "Light" }, { value: "dark", label: "Dark" }]} />
      </div>
      <div ref={box} className="flex min-h-0 flex-1 justify-center">
        {/* Drawn once there is an email: a sandboxed frame that starts empty can stay empty. */}
        {html ? (
          <div className="h-full shrink-0 overflow-hidden rounded-[10px] bg-white shadow-rest" style={{ width: WIDTH[device] * scale }}>
            <iframe key={mode} title={`${t.name} preview`} sandbox="" srcDoc={html} className="origin-top-left border-0" style={{ width: WIDTH[device], height: `${100 / scale}%`, transform: `scale(${scale})` }} />
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Preview({ t, brand, session, ws, onMade, onBack, onAll, routed, onClose }: Omit<Props, "start"> & { t: EmailTemplate; onBack: () => void; /** To the whole gallery, when it isn't what's behind this. */ onAll?: () => void }) {
  const [about, setAbout] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  /** Tia couldn't write it: the sample can still be used. */
  const [stuck, setStuck] = useState(false);

  const finish = async (made: MadeEmail) => {
    try {
      await onMade(made);
    } catch (e) {
      setError(errorText(e));
    }
  };
  const use = async () => {
    setBusy(true);
    setError("");
    setStuck(false);
    try {
      const r = await postJson<{ doc: EmailDoc; subject: string; preheader: string }>(session, "/api/email/template", { workspaceId: ws, template: t.slug, about });
      await finish({ name: t.name, ...r });
    } catch (e) {
      setError(`Tia couldn't write it: ${errorText(e)}`);
      setStuck(true);
    }
    setBusy(false);
  };
  const sample = async () => {
    setBusy(true);
    setError("");
    await finish({ name: t.name, subject: t.subject, preheader: t.preheader, doc: sampleDoc(templateDoc(t)) });
    setBusy(false);
  };
  const facts: [string, string][] = [
    ["Subject", t.subject],
    ["When", t.when],
    ["Sends", t.sends === "auto" ? "On its own, from a workflow" : "When you send it"],
    ["For", `${caseLabel(t.useCase)}, ${t.industry === "general" ? "any business" : industryLabel(t.industry)}`],
  ];

  return (
    <Wizard
      name="Email templates"
      title={t.name}
      sub={t.blurb}
      stage={<EmailPicture t={t} brand={brand} />}
      stageLive
      routed={routed}
      onBack={() => !busy && onBack()}
      onClose={onClose}
      footer={
        <>
          <Button icon={<Sparkle size={14} />} onClick={() => void use()} busy={busy}>
            {busy ? "Tia is writing…" : stuck ? "Try again" : "Use template"}
          </Button>
          {stuck ? (
            <Button variant="ghost" disabled={busy} onClick={() => void sample()}>
              Use the sample words
            </Button>
          ) : null}
          {onAll ? (
            <Button variant="ghost" disabled={busy} onClick={onAll}>
              All templates
            </Button>
          ) : null}
          {/* Where there's no room beside the words, the email goes under them. */}
          <div className="mt-5 h-[560px] basis-full rounded-lg bg-paper-deep @[880px]:hidden">
            <EmailPicture t={t} brand={brand} />
          </div>
        </>
      }
    >
      <dl className="mb-6 grid grid-cols-[72px_1fr] gap-x-3 gap-y-2 text-[13px]">
        {facts.map(([k, v]) => (
          <Fragment key={k}>
            <dt className="text-muted">{k}</dt>
            <dd className="min-w-0 [overflow-wrap:anywhere] text-ink">{v}</dd>
          </Fragment>
        ))}
      </dl>
      <Field label="Details to include">
        <textarea value={about} disabled={busy} onChange={(e) => setAbout(e.target.value)} rows={4} maxLength={2000} placeholder="Dates, prices, names" className="w-full resize-none rounded-lg bg-card px-3.5 py-3 text-[14px] leading-relaxed shadow-input outline-none placeholder:text-faint focus:shadow-input-hover disabled:opacity-60" />
      </Field>
      <ErrorNote message={error} className="mt-3" />
    </Wizard>
  );
}
