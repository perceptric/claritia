"use client";

// The brand card (docs/brand-reader.md, docs/ai-build-plan.md Part 1): the reader's steps live while it runs, then the
// logo, colors by role, fonts, 3 sample photos and the voice line beside a sample form and email in that brand. The
// voice line and both guides have Edit; "Looks right" saves the card. Used on Settings › Brand and, later, sign-up.

import { useState } from "react";
import { cardOf, ROLE_LABEL, roleHex, type Card, type CardKit } from "@/lib/brand/card";
import { stepList, type ReadSteps } from "@/lib/brand/readSteps";
import { FieldName } from "../fieldIcons";
import { Check, Pencil, Refresh, Undo } from "../../Icons";
import { askConfirm } from "../Dialogs";
import { Badge, Button, ErrorNote, errorText, must, Spinner, type ViewProps } from "../ui";

const ICON = 13;
const VOICE_MAX = 200;
const DESIGN_MAX = 18_000;
const IMAGE_MAX = 4_000;
const GUIDE_ROWS = 14;
const VOICE_ROWS = 2;
const BUTTON_WEIGHT = 500;
type Part = "voice" | "design" | "image";
const PARTS: Record<Part, { label: string; max: number; rows: number }> = {
  voice: { label: "Voice line", max: VOICE_MAX, rows: VOICE_ROWS },
  design: { label: "Design guide", max: DESIGN_MAX, rows: GUIDE_ROWS },
  image: { label: "Image style guide", max: IMAGE_MAX, rows: GUIDE_ROWS },
};

/** The read's steps in order: done, running, failed or waiting, each with its note. */
export function ReadStepsList({ steps }: { steps: ReadSteps }) {
  return (
    <ol className="flex flex-col gap-2" aria-live="polite">
      {stepList(steps).map((s) => (
        <li key={s.id} className="flex min-w-0 flex-wrap items-center gap-2 text-[13px]">
          <StepMark state={s.state} />
          <span className={s.state === "waiting" ? "text-muted" : "text-ink"}>{s.label}</span>
          {s.note ? <span className="text-[12px] text-muted">{s.note}</span> : null}
        </li>
      ))}
    </ol>
  );
}

function StepMark({ state }: { state: string }) {
  if (state === "running") return <Spinner size={ICON} />;
  if (state === "done")
    return (
      <span role="img" aria-label="Done" className="inline-flex text-sage">
        <Check size={ICON} />
      </span>
    );
  if (state === "failed") return <Badge tone="red">Skipped</Badge>;
  return <span className="inline-block size-[13px] rounded-full shadow-outline" aria-hidden="true" />;
}

type Props = Pick<ViewProps, "sb"> & { kit: CardKit; reading: boolean; onChanged: () => void; onReadAgain: (startOver: boolean) => Promise<void> };

export function BrandCard({ sb, kit, reading, onChanged, onReadAgain }: Props) {
  const card = cardOf(kit);
  const [editing, setEditing] = useState<"" | Part>("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const open = (part: Part) => {
    const saved: Record<Part, string | null | undefined> = { voice: kit.voice_line, design: kit.design_guide, image: kit.image_guide };
    setText(saved[part] ?? "");
    setEditing(part);
  };
  const save = () =>
    run(async () => {
      must(await sb.rpc("brand_guide_save", { p_kit: kit.id, p_part: editing, p_text: text }));
      setEditing("");
      onChanged();
    });
  const ok = () =>
    run(async () => {
      must(await sb.rpc("brand_card_ok", { p_kit: kit.id }));
      onChanged();
    });
  const startOver = async () => {
    if (!(await askConfirm("Start over?", { body: "Your edits to the guides and voice line are replaced by a fresh read.", ok: "Start over", danger: true }))) return;
    await run(() => onReadAgain(true));
  };

  const started = Object.keys(card.steps).length > 0;
  const part = editing ? PARTS[editing] : null;
  return (
    <div className="flex flex-col gap-5 px-5 py-5">
      {reading || (started && !card.hasGuides) ? <ReadStepsList steps={card.steps} /> : null}
      {card.colors.length ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-5">
            <Logo card={card} />
            <section className="flex flex-col gap-2">
              <span className="label-mono">Colors</span>
              <div className="flex flex-wrap gap-3">
                {card.colors.map((c) => (
                  <span key={c.role} className="flex min-w-[96px] flex-col overflow-hidden rounded-[10px] shadow-rest">
                    <span className="h-10" style={{ background: c.hex }} />
                    <span className="flex flex-col px-2.5 py-1.5">
                      <span className="text-[12.5px] text-ink">{ROLE_LABEL[c.role]}</span>
                      <span className="font-mono text-[11.5px] text-muted">{c.hex}</span>
                    </span>
                  </span>
                ))}
              </div>
            </section>
            <section className="flex flex-col gap-1">
              <span className="label-mono">Fonts</span>
              <span className="text-[18px] text-ink" style={{ fontFamily: card.fonts.headingStack }}>
                {card.fonts.heading ?? card.fonts.body ?? "System font"}
              </span>
              <span className="text-[13px] text-muted" style={{ fontFamily: card.fonts.bodyStack }}>
                {card.fonts.body ?? "System font"}
              </span>
            </section>
            {card.photos.length ? (
              <section className="flex flex-col gap-2">
                <span className="label-mono">Photos</span>
                <div className="grid grid-cols-3 gap-2">
                  {card.photos.map((p) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={p.url} src={p.url} alt={p.alt} className="aspect-[4/3] w-full rounded-[8px] object-cover" />
                  ))}
                </div>
              </section>
            ) : null}
            <section className="flex flex-col gap-1.5">
              <span className="flex flex-wrap items-center gap-2">
                <span className="label-mono">Voice</span>
                <Button variant="plain" size="sm" icon={<Pencil size={ICON} />} onClick={() => open("voice")} disabled={busy}>
                  Edit
                </Button>
              </span>
              <p className="text-[13px] text-ink">{card.voice || "Not written yet."}</p>
            </section>
          </div>
          <Samples card={card} name={kit.name} />
        </div>
      ) : null}

      {part ? (
        <div className="flex flex-col gap-2">
          <label htmlFor="brand-edit">
            <FieldName>{part.label}</FieldName>
          </label>
          <textarea
            id="brand-edit"
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, part.max))}
            rows={part.rows}
            className="w-full resize-y rounded-md bg-card px-3 py-2 font-mono text-[12.5px] leading-relaxed text-ink shadow-input outline-none"
          />
          <span className="flex flex-wrap items-center gap-2">
            <Button size="sm" busy={busy} onClick={() => void save()}>
              Save
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setEditing("")} disabled={busy}>
              Cancel
            </Button>
            <span className="text-[12px] text-muted">{`${text.length.toLocaleString()} / ${part.max.toLocaleString()}`}</span>
          </span>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {card.colors.length && !kit.card_ok_at ? (
          <Button size="sm" icon={<Check size={ICON} />} busy={busy} disabled={reading} onClick={() => void ok()}>
            Looks right
          </Button>
        ) : null}
        {card.hasGuides ? (
          <>
            <Button variant="ghost" size="sm" icon={<Pencil size={ICON} />} disabled={busy} onClick={() => open("design")}>
              Edit design guide
            </Button>
            <Button variant="ghost" size="sm" icon={<Pencil size={ICON} />} disabled={busy} onClick={() => open("image")}>
              Edit image style guide
            </Button>
          </>
        ) : null}
        {kit.source_url ? (
          <>
            <Button variant="ghost" size="sm" icon={<Refresh size={ICON} />} disabled={busy || reading} onClick={() => void run(() => onReadAgain(false))}>
              Read again
            </Button>
            <Button variant="plain" size="sm" icon={<Undo size={ICON} />} disabled={busy || reading} onClick={() => void startOver()}>
              Start over
            </Button>
          </>
        ) : null}
      </div>
      <ErrorNote message={error} />
    </div>
  );
}

function Logo({ card }: { card: Card }) {
  if (card.logo.light)
    return (
      <span className="flex flex-wrap items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={card.logo.light} alt="Logo" className="h-10 max-w-[180px] object-contain" />
        {card.logo.dark ? (
          <span className="flex h-12 items-center rounded-[8px] px-3" style={{ background: roleHex(card, "ink") }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={card.logo.dark} alt="Logo on dark" className="h-8 max-w-[160px] object-contain" />
          </span>
        ) : null}
      </span>
    );
  return null;
}

/** A sample form and a sample email in the brand, so a person sees what builds will look like before saying it's right. */
function Samples({ card, name }: { card: Card; name: string }) {
  const ink = roleHex(card, "ink");
  const surface = roleHex(card, "surface");
  const primary = roleHex(card, "primary");
  const muted = roleHex(card, "muted");
  const hairline = roleHex(card, "hairline");
  const btn = { background: primary, color: surface, borderRadius: card.button?.radius ?? "6px", fontWeight: Number(card.button?.weight) || BUTTON_WEIGHT, textTransform: card.button?.transform ?? undefined, fontFamily: card.fonts.bodyStack } as const;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <span className="label-mono">Samples</span>
      <div className="flex flex-col gap-3 rounded-[10px] p-5 shadow-rest" style={{ background: surface, color: ink, fontFamily: card.fonts.bodyStack }}>
        <span className="text-[20px] font-semibold" style={{ fontFamily: card.fonts.headingStack }}>
          Get in touch
        </span>
        <span className="h-10 px-3 text-[13px] leading-10" style={{ border: `1px solid ${hairline}`, borderRadius: card.field?.radius ?? "6px", color: muted }}>
          Work email
        </span>
        <span className="inline-flex h-10 w-fit items-center px-5 text-[14px]" style={btn}>
          Send
        </span>
      </div>
      <div className="flex flex-col gap-3 rounded-[10px] p-5 shadow-rest" style={{ background: surface, color: ink, fontFamily: card.fonts.bodyStack }}>
        {card.logo.light ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={card.logo.light} alt="" className="h-6 w-fit max-w-[120px] object-contain" />
        ) : (
          <span className="text-[13px] font-semibold">{name}</span>
        )}
        <span className="text-[18px] font-semibold" style={{ fontFamily: card.fonts.headingStack }}>
          Welcome aboard
        </span>
        <span className="text-[13px] leading-relaxed" style={{ color: muted }}>
          {card.voice || "Thanks for signing up. Here's what happens next."}
        </span>
        <span className="inline-flex h-9 w-fit items-center px-4 text-[13px]" style={btn}>
          Get started
        </span>
      </div>
    </div>
  );
}
