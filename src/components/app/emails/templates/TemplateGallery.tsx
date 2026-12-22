"use client";

// The email template gallery (docs/email-templates-plan.md, "In the app"): every template in the person's own brand,
// with a search and the Use case and Industry menus. A card opens its preview on a computer, a phone and in dark mode.
// Use template has Tia put it in the business's words (/api/email/template) and hands the email back; the caller makes
// the draft or fills the step. When Tia can't, the sample can be used as it is. Nothing here sends.

import type { Session } from "@supabase/supabase-js";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { EmailDoc } from "@/lib/design/email/doc";
import { EMAIL_TEMPLATES, emailTemplateBySlug } from "@/lib/design/email/gallery/catalog";
import { browse, industryLabel, menuChoices, NO_PICKS, caseLabel, type EmailPicks } from "@/lib/design/email/gallery/filter";
import { templateDoc } from "@/lib/design/email/gallery/kit";
import type { EmailTemplate, UseCaseId } from "@/lib/design/email/gallery/types";
import { sampleDoc } from "@/lib/design/email/gallery/words";
import type { Industry } from "@/lib/forms/gallery/types";
import { ChevronLeft, Search, Sparkle, X } from "../../../Icons";
import { Select } from "../../Select";
import { Button, Empty, ErrorNote, errorText, IconButton, postJson, Segmented } from "../../ui";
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
  onClose: () => void;
};

export function TemplateGallery({ session, ws, brand, start = null, onMade, onClose }: Props) {
  const [picks, setPicks] = useState<EmailPicks>(NO_PICKS);
  const [text, setText] = useState("");
  const [open, setOpen] = useState<EmailTemplate | null>(() => emailTemplateBySlug(start ?? "") ?? null);
  const [busy, setBusy] = useState(false);
  const list = useMemo(() => browse(picks, text), [picks, text]);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const was = document.activeElement as HTMLElement | null;
    return () => was?.focus?.();
  }, []);
  // Going in or out of a preview takes away the button that had the keyboard: the dialog has it next, so Escape works.
  useEffect(() => panel.current?.focus({ preventScroll: true }), [open]);
  const node = (
    <div className="anim-fade fixed inset-0 z-[90] flex items-center justify-center bg-scrim p-3 sm:p-6" onMouseDown={() => !busy && onClose()}>
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={open ? open.name : "Email templates"}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key !== "Escape" || busy) return;
          e.stopPropagation();
          if (open && open.slug !== start) setOpen(null);
          else onClose();
        }}
        className="anim-rise-sm flex h-full max-h-[860px] w-full max-w-[1160px] flex-col overflow-hidden rounded-2xl bg-card shadow-float outline-none"
      >
        <div className="flex items-center gap-2 border-b border-line px-4 py-3 sm:px-6">
          {open ? (
            <IconButton label="All templates" disabled={busy} onClick={() => setOpen(null)} className="-ml-2">
              <ChevronLeft size={16} />
            </IconButton>
          ) : null}
          <h2 className="min-w-0 flex-1 text-[18px] leading-tight font-semibold tracking-[-0.02em]">{open ? open.name : "Email templates"}</h2>
          <IconButton label="Close" disabled={busy} onClick={onClose} className="-mr-2">
            <X size={15} />
          </IconButton>
        </div>
        {/* Hidden, so the list keeps its place while a preview is open. */}
        <div className={`min-h-0 flex-1 flex-col ${open ? "hidden" : "flex"}`}>
          <Filters picks={picks} setPicks={setPicks} text={text} setText={setText} />
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 sm:px-6">
            <p className="py-2 text-[12.5px] text-muted tabular-nums" role="status">{list.length === 1 ? "1 template" : `${list.length} templates`}</p>
            {list.length ? (
              <div className="grid gap-3.5 pt-0.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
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
          </div>
        </div>
        {open ? <Preview key={open.slug} t={open} brand={brand} session={session} ws={ws} busy={busy} setBusy={setBusy} onMade={onMade} /> : null}
      </div>
    </div>
  );
  return typeof document === "undefined" ? node : createPortal(node, document.body);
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
    <div className="flex flex-wrap items-center gap-2 px-4 pt-4 sm:px-6">
      <label className="flex h-9 min-w-[200px] flex-1 items-center gap-2 rounded-md bg-card px-3 text-muted shadow-input">
        <Search size={14} />
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Search ${EMAIL_TEMPLATES.length} templates`} aria-label="Search email templates" className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-muted" />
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

function Preview({ t, brand, session, ws, busy, setBusy, onMade }: Pick<Props, "session" | "ws" | "brand" | "onMade"> & { t: EmailTemplate; busy: boolean; setBusy: (b: boolean) => void }) {
  const [device, setDevice] = useState<Device>("desktop");
  const [mode, setMode] = useState<Mode>("light");
  const [about, setAbout] = useState("");
  const [error, setError] = useState("");
  /** Tia couldn't write it: the sample can still be used. */
  const [stuck, setStuck] = useState(false);
  const html = useMemo(() => (brand ? brandHtml(templateDoc(t), brand, mode === "dark") : ""), [t, brand, mode]);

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

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
      <div className="order-2 flex min-w-0 flex-1 flex-col bg-paper md:order-1 md:min-h-0">
        <div className="flex flex-wrap items-center justify-center gap-2 px-4 py-3">
          <Segmented<Device> label="Screen" size="sm" value={device} onChange={setDevice} options={[{ value: "desktop", label: "Desktop" }, { value: "phone", label: "Phone" }]} />
          <Segmented<Mode> label="Light or dark" size="sm" value={mode} onChange={setMode} options={[{ value: "light", label: "Light" }, { value: "dark", label: "Dark" }]} />
        </div>
        <div className="flex min-h-[420px] flex-1 justify-center overflow-hidden px-4 pb-4">
          {/* Drawn once there is an email: a sandboxed frame that starts empty can stay empty. */}
          {html ? <iframe key={mode} title={`${t.name} preview`} sandbox="" srcDoc={html} className="h-full min-h-[420px] rounded-[10px] border-0 bg-white shadow-rest md:min-h-0" style={{ width: WIDTH[device], maxWidth: "100%" }} /> : null}
        </div>
      </div>
      <div className="order-1 flex w-full shrink-0 flex-col gap-4 border-line px-4 py-4 sm:px-6 md:order-2 md:w-[340px] md:overflow-y-auto md:border-l">
        <p className="text-[13.5px] text-body">{t.blurb}</p>
        <dl className="grid grid-cols-[84px_1fr] gap-x-3 gap-y-2 text-[13px]">
          <dt className="text-muted">Subject</dt>
          <dd className="text-ink">{t.subject}</dd>
          <dt className="text-muted">When</dt>
          <dd className="text-ink">{t.when}</dd>
          <dt className="text-muted">Sends</dt>
          <dd className="text-ink">{t.sends === "auto" ? "On its own, from a workflow" : "When you send it"}</dd>
          <dt className="text-muted">For</dt>
          <dd className="text-ink">
            {caseLabel(t.useCase)}, {t.industry === "general" ? "any business" : industryLabel(t.industry)}
          </dd>
        </dl>
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-ink">What should it say?</span>
          <textarea value={about} disabled={busy} onChange={(e) => setAbout(e.target.value)} rows={4} maxLength={2000} placeholder="Dates, prices, names, or anything else to include" className="w-full resize-none rounded-md bg-card px-3 py-2 text-[13.5px] leading-relaxed text-ink shadow-input outline-none disabled:opacity-60" />
        </label>
        <ErrorNote message={error} />
        <div className="flex flex-wrap gap-2">
          <Button icon={<Sparkle size={14} />} onClick={() => void use()} busy={busy}>
            {busy ? "Tia is writing…" : stuck ? "Try again" : "Use template"}
          </Button>
          {stuck ? (
            <Button variant="ghost" disabled={busy} onClick={() => void sample()}>
              Use the sample words
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
