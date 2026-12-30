"use client";

// One form template on a page of its own (docs/form-templates.md): what it's for, its look and its pages on the left,
// the real form on the right, as Use template makes it. The look is the template's own style as its card shows it,
// another style, a workspace brand, or Claritia's plain one. Use template makes the form and opens it in Form Studio.
// Tia's box takes what to change first: the form opens with that request already sent to her (firstAsk.ts).

import { useMemo, useRef, useState } from "react";
import { OWN_LOOK } from "@/lib/brandStart";
import { industryLabel, questionCount, templateTheme } from "@/lib/forms/gallery/catalog";
import { kitWorkflows } from "@/lib/forms/gallery/kit";
import { withPages, type PagesMode } from "@/lib/forms/gallery/pages";
import { B2B_THEMES, OTHER_THEMES, themeById } from "@/lib/forms/gallery/themes";
import type { FormTemplate } from "@/lib/forms/gallery/types";
import { FIRST_ASK, keepFirstAsk } from "@/lib/studio/firstAsk";
import { styleCssById } from "@/lib/studio/styleCss";
import { templateDraft } from "@/lib/studio/templatePage";
import { ArrowUp, Plus } from "../../Icons";
import { OwnAiButton } from "../forms/OwnAi";
import { AiAvatar, AiMark } from "../Ai";
import { FormPreview } from "../forms/shared";
import { Select } from "../Select";
import { Button, ErrorNote, errorText, Field, IconButton, postJson, Segmented, type ViewProps } from "../ui";
import { SELECT, Wizard } from "../Wizard";
import { PagesSwitch, useBrandKits } from "./formParts";
import { formsChanged } from "./formsChanged";

/** The looks: a style (its id), a brand kit (its id), or plain. */
type Look = { kind: "style"; id: string } | { kind: "kit"; id: string } | { kind: "plain" };
const keyOf = (l: Look) => (l.kind === "plain" ? "plain" : `${l.kind}:${l.id}`);

/** A style's colors, as a small pill. */
function StyleSwatch({ id }: { id: string }) {
  const th = themeById(id);
  return (
    <span aria-hidden="true" className="inline-flex h-3 w-5 shrink-0 overflow-hidden rounded-full shadow-chip">
      <i className="flex-1" style={{ background: th.soft }} />
      <i className="flex-1" style={{ background: th.accent }} />
    </span>
  );
}

type Device = "desktop" | "phone";
const WIDTH: Record<Device, number> = { desktop: 680, phone: 390 };

/** The form itself, as its visitors see it, on a computer or a phone. */
function FormStage({ children }: { children: React.ReactNode }) {
  const [device, setDevice] = useState<Device>("desktop");
  return (
    <div className="flex h-full min-w-0 flex-1 flex-col gap-3 p-4">
      <div className="flex justify-center">
        <Segmented<Device> label="Screen" size="sm" value={device} onChange={setDevice} options={[{ value: "desktop", label: "Desktop" }, { value: "phone", label: "Phone" }]} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]">
        <div className="keep-light mx-auto min-w-0 overflow-hidden rounded-[12px] shadow-rest" style={{ maxWidth: WIDTH[device] }}>
          {children}
        </div>
      </div>
    </div>
  );
}

/** Requests that fit this template, in the owner's own words. */
function ideasFor(t: FormTemplate, questions: number): string[] {
  const kinds = new Set(t.schema.pages.flatMap((p) => p.fields).map((f) => f.kind));
  return [
    questions > 8 ? "Shorten the form to the essential questions" : "Add a question about budget",
    kinds.has("file") ? "Add a question about timing" : "Add a file upload",
    "Translate the form into Spanish",
  ];
}

/** Tia on the template: anything about the form can be changed by asking her, from here on. */
function TiaAsk({ ideas, text, setText, onSend, busy }: { ideas: string[]; text: string; setText: (v: string) => void; onSend: () => void; busy: boolean }) {
  const box = useRef<HTMLTextAreaElement>(null);
  const ready = !!text.trim() && !busy;
  return (
    <section aria-label="Tia" data-tia-template="" className="flex min-w-0 flex-col gap-3 rounded-xl bg-paper p-4">
      <div className="flex min-w-0 items-start gap-3">
        <AiAvatar size={36} working={busy && !!text.trim()} />
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className="text-[14px] font-semibold text-ink">Customize with Tia</h3>
          <p className="text-[13px] leading-[1.5] text-muted">Every part of this form can be adjusted by asking Tia: questions, wording, design, pages and logic.</p>
        </div>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) onSend();
        }}
        className="flex min-w-0 items-end gap-1 rounded-lg bg-card p-2 pl-3.5 shadow-rest"
      >
        <textarea
          ref={box}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            if (ready) onSend();
          }}
          rows={1}
          data-later=""
          maxLength={FIRST_ASK}
          disabled={busy}
          aria-label="Ask Tia"
          placeholder="Describe a change"
          className="max-h-40 min-h-8 min-w-0 flex-1 resize-none self-center bg-transparent py-1 text-[14px] leading-relaxed text-ink outline-none [field-sizing:content] placeholder:text-faint"
        />
        <IconButton label="Send" type="submit" disabled={!ready} className={`disabled:opacity-100 ${ready ? "bg-brand text-on-brand hover:bg-brand-hover hover:text-on-brand" : "bg-chip text-faint hover:bg-chip hover:text-faint"}`}>
          <ArrowUp size={15} />
        </IconButton>
      </form>
      <div className="flex min-w-0 flex-wrap gap-1.5">
        {ideas.map((x) => (
          <button
            key={x}
            type="button"
            disabled={busy}
            onClick={() => {
              setText(x);
              box.current?.focus();
            }}
            className="press inline-flex min-h-7 min-w-0 items-center gap-1.5 rounded-sm bg-card px-2.5 py-1 text-left text-[13px] text-body shadow-chip hover:text-ink focus-visible:shadow-focus focus-visible:outline-none"
          >
            <AiMark size={12} />
            {x}
          </button>
        ))}
      </div>
    </section>
  );
}

export function FormTemplatePage({
  t,
  pages,
  setPages,
  style,
  setStyle,
  sb,
  ws,
  session,
  navigate,
  onClose,
}: ViewProps & { t: FormTemplate; pages: PagesMode; setPages: (m: PagesMode) => void; /** Another style than its own (or "own", their brand), from the website or the menu; the address keeps it. */ style: string | null; setStyle: (id: string | null) => void; onClose: () => void }) {
  const kits = useBrandKits(sb, ws.id);
  const [other, setOther] = useState<Look | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ask, setAsk] = useState("");
  // The set the template's own style is from comes first in the menu.
  const styles = themeById(templateTheme(t)).b2b ? [...B2B_THEMES, ...OTHER_THEMES] : [...OTHER_THEMES, ...B2B_THEMES];
  // Their own brand, asked for on the website: the template's own style until it's read, or when there's none.
  const own = style === OWN_LOOK ? kits.find((k) => k.studio_css) : undefined;
  const look: Look = other ?? (own ? { kind: "kit", id: own.id } : { kind: "style", id: style && style !== OWN_LOOK ? style : templateTheme(t) });
  const kit = look.kind === "kit" ? kits.find((k) => k.id === look.id) : undefined;
  // The page the template becomes, on one page or in pages, in that look's stylesheet, as Use template makes it.
  const shown = useMemo(() => withPages(t, pages), [t, pages]);
  const css = look.kind === "style" ? styleCssById(look.id) : (kit?.studio_css ?? "");
  const form = useMemo(() => templateDraft(shown, css), [shown, css]);

  const use = async () => {
    setBusy(true);
    setError("");
    try {
      const r = await postJson<{ id: string }>(session, "/api/forms/templates", { workspaceId: ws.id, template: t.id, ...(kit ? { kitId: kit.id } : look.kind === "style" ? { theme: look.id } : { plain: true }), pages });
      formsChanged(ws.id);
      keepFirstAsk(r.id, ask);
      navigate("forms", r.id);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  const pick = (key: string) => {
    const [kind, id = ""] = key.split(":");
    if (kind === "style") return (setStyle(id === templateTheme(t) ? null : id), setOther(null));
    setOther(kind === "kit" ? { kind, id } : { kind: "plain" });
  };
  const questions = questionCount(t);
  const facts: [string, string][] = [
    ["For", industryLabel(t.industry)],
    ["Questions", String(questions)],
    ["Includes", kitWorkflows(t).length ? "A draft follow-up workflow" : "The form"],
  ];

  return (
    <Wizard
      name="Form templates"
      title={t.name}
      sub={t.blurb}
      stage={
        <FormStage>
          <FormPreview key={`${pages}:${keyOf(look)}`} form={form} logo={kit?.logo_url ?? null} />
        </FormStage>
      }
      stageLive
      onClose={() => !busy && onClose()}
      footer={
        <Button icon={<Plus size={14} />} onClick={() => void use()} busy={busy}>
          {busy ? "Creating…" : "Use template"}
        </Button>
      }
    >
      <dl className="mb-7 grid grid-cols-[88px_1fr] gap-x-3 gap-y-2 text-[13px]">
        {facts.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted">{k}</dt>
            <dd className="min-w-0 [overflow-wrap:anywhere] text-ink">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col gap-5">
        <Field label="Appearance">
          <Select<string>
            ariaLabel="Style"
            className={SELECT}
            value={kit || look.kind !== "kit" ? keyOf(look) : "plain"}
            options={[
              ...styles.map((th) => ({ value: `style:${th.id}`, label: `${th.name} style`, hint: th.mood, group: th.b2b ? "B2B styles" : "Styles", icon: <StyleSwatch id={th.id} /> })),
              ...kits.map((k) => ({ value: `kit:${k.id}`, label: k.name, group: "Brand kits" })),
              { value: "plain", label: "Default", group: "Other" },
            ]}
            onChange={pick}
          />
        </Field>
        <div className="flex flex-col items-start gap-2">
          <Field label="Pages">
            <PagesSwitch value={pages} onChange={setPages} />
          </Field>
          {shown.schema.pages.length > 1 ? (
            <ol aria-label="Page list" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
              {shown.schema.pages.map((p, i) => (
                <li key={i} className="flex items-center gap-1.5">
                  <span className="text-faint tabular-nums">{i + 1}</span>
                  {p.title ?? `Page ${i + 1}`}
                </li>
              ))}
            </ol>
          ) : null}
        </div>
        <TiaAsk ideas={ideasFor(t, questions)} text={ask} setText={setAsk} onSend={() => void use()} busy={busy} />
        <span className="flex">
          <OwnAiButton />
        </span>
      </div>
      <ErrorNote message={error} className="mt-4" />
    </Wizard>
  );
}
