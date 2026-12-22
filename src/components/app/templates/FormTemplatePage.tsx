"use client";

// One form template on a page of its own (docs/form-templates.md): what it's for, its look and its pages on the left,
// the real form on the right, as Use template makes it. The look is the template's own style as its card shows it,
// another style, a workspace brand, or Claritia's plain one. Use template makes the form and opens it in Form Studio.

import { useMemo, useState } from "react";
import { industryLabel, questionCount, templateTheme } from "@/lib/forms/gallery/catalog";
import { kitWorkflows } from "@/lib/forms/gallery/kit";
import { withPages, type PagesMode } from "@/lib/forms/gallery/pages";
import { themeById, THEMES } from "@/lib/forms/gallery/themes";
import type { FormTemplate } from "@/lib/forms/gallery/types";
import { styleCssById } from "@/lib/studio/styleCss";
import { templateDraft } from "@/lib/studio/templatePage";
import { Plus } from "../../Icons";
import { FormPreview } from "../forms/shared";
import { Select } from "../Select";
import { Button, ErrorNote, errorText, Field, postJson, Segmented, type ViewProps } from "../ui";
import { SELECT, Wizard } from "../Wizard";
import { formsChanged, PagesSwitch, useBrandKits } from "./formParts";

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
}: ViewProps & { t: FormTemplate; pages: PagesMode; setPages: (m: PagesMode) => void; /** Another style than its own, from the website or the menu; the address keeps it. */ style: string | null; setStyle: (id: string | null) => void; onClose: () => void }) {
  const kits = useBrandKits(sb, ws.id);
  const [other, setOther] = useState<Look | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const look: Look = other ?? { kind: "style", id: style ?? templateTheme(t) };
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
    ["Comes with", kitWorkflows(t).length ? "A follow-up workflow, as a draft" : "The form"],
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
          {busy ? "Making it…" : "Use template"}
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
        <Field label="Look">
          <Select<string>
            ariaLabel="Look"
            className={SELECT}
            value={kit || look.kind !== "kit" ? keyOf(look) : "plain"}
            options={[
              ...THEMES.map((th) => ({ value: `style:${th.id}`, label: `${th.name} style`, hint: th.mood, group: "Styles", icon: <StyleSwatch id={th.id} /> })),
              ...kits.map((k) => ({ value: `kit:${k.id}`, label: k.name, group: "Brand kits" })),
              { value: "plain", label: "Plain", group: "Other" },
            ]}
            onChange={pick}
          />
        </Field>
        <div className="flex flex-col items-start gap-2">
          <Field label="Pages">
            <PagesSwitch value={pages} onChange={setPages} />
          </Field>
          {shown.schema.pages.length > 1 ? (
            <ol aria-label="Page list" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-muted">
              {shown.schema.pages.map((p, i) => (
                <li key={i} className="flex items-center gap-1.5">
                  <span className="text-faint tabular-nums">{i + 1}</span>
                  {p.title ?? `Page ${i + 1}`}
                </li>
              ))}
            </ol>
          ) : null}
        </div>
      </div>
      <ErrorNote message={error} className="mt-4" />
    </Wizard>
  );
}
