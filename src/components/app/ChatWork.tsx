"use client";

// What Tia made, beside the chat (docs/tia-everywhere.md, What Tia made): the real form or email on the left of the Chat
// page, as visitors and readers get it, with its state and Edit, which opens its editor. It opens by itself when a reply
// makes or changes one, and reads again after each change. A chat that made several has them all in the menu on top.
// Loaded only when there's something to show, since it draws whole forms and emails.

import { useEffect, useMemo } from "react";
import { kitsBrandFirst } from "@/lib/brand/workspaceKit";
import { editHref, workOf, type Made, type Work } from "@/lib/agent/made";
import { draftInStudio, type StudioCopy } from "@/lib/forms/studioCopy";
import type { Form } from "@/lib/forms/schema";
import { X } from "../Icons";
import { workKey, WorkTile } from "./AgentBar";
import { CAMPAIGN_LABEL, CAMPAIGN_TONE } from "./emails/Campaigns";
import {
  previewHtml,
  type CanvasKit,
  type CanvasRow,
} from "./emails/canvas/preview";
import { FormPreview, STATUS, type FormRow } from "./forms/shared";
import { ScaledMail } from "./ScaledMail";
import { Select } from "./Select";
import {
  Badge,
  Button,
  ErrorNote,
  IconButton,
  Loading,
  must,
  useQuery,
  type Tone,
  type ViewProps,
} from "./ui";

type Shown =
  | { kind: "form"; name: string; status: FormRow["status"]; form: Form; logo: string | null }
  | { kind: "email"; name: string; status: string; row: CanvasRow; kits: CanvasKit[] };

/** The form as Form Studio shows it now (its own copy when it has one), or the email with the brand it's drawn in. */
async function read(sb: ViewProps["sb"], ws: string, work: Work): Promise<Shown | null> {
  if (work.kind === "form") {
    const [f, chat] = await Promise.all([
      sb.from("forms").select("name, status, draft, brand_kit_id").eq("id", work.id).eq("workspace_id", ws).maybeSingle(),
      sb.from("form_chats").select("id, state, body").eq("workspace_id", ws).eq("form_id", work.id).order("updated_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    const row = must(f) as Pick<FormRow, "name" | "status" | "draft" | "brand_kit_id"> | null;
    if (!row) return null;
    const kit = row.brand_kit_id ? ((await sb.from("brand_kits").select("logo_url").eq("id", row.brand_kit_id).maybeSingle()).data as { logo_url: string | null } | null) : null;
    return { kind: "form", name: row.name, status: row.status, form: draftInStudio(row.draft, (chat.data as StudioCopy | null) ?? null, row.name), logo: kit?.logo_url ?? null };
  }
  const [e, kits] = await Promise.all([
    sb.from("emails").select("id, name, subject, preheader, status, doc, html").eq("id", work.id).eq("workspace_id", ws).maybeSingle(),
    kitsBrandFirst<CanvasKit>(sb, ws, "id, tokens, logo_url, design"),
  ]);
  const row = must(e) as unknown as CanvasRow | null;
  return row ? { kind: "email", name: row.name, status: row.status, row, kits: must(kits) ?? [] } : null;
}

export function ChatWork({
  sb,
  ws,
  navigate,
  made,
  works,
  onPick,
  onName,
  onClose,
}: Pick<ViewProps, "sb" | "ws"> & {
  /** Opens a page of the app. */
  navigate: (href: string) => void;
  made: Made;
  /** Every form and email in the chat, newest first. */
  works: Made[];
  onPick: (href: string) => void;
  /** Its name, read for a chat that doesn't have it. */
  onName: (name: string) => void;
  onClose: () => void;
}) {
  const work = workOf(made.href)!;
  // Always read again on opening: it may have been edited since.
  const q = useQuery(workKey(ws.id, work.id), () => read(sb, ws.id, work), {
    staleMs: 0,
  });
  const it = q.data;
  const name = it?.name || made.name || made.kind;
  const missing = it && !made.name ? it.name : "";
  useEffect(() => {
    if (missing) onName(missing);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missing]);
  const draft = it?.status === "draft";
  const [label, tone]: [string, Tone] = !it
    ? ["", "gray"]
    : it.kind === "form"
      ? STATUS[it.status]
      : [CAMPAIGN_LABEL[it.status] ?? it.status, CAMPAIGN_TONE[it.status] ?? "gray"];

  return (
    <section
      aria-label={`${made.kind} preview`}
      onKeyDown={(e) => e.key === "Escape" && !e.defaultPrevented && onClose()}
      className="flex min-h-0 min-w-0 flex-1 flex-col bg-paper"
    >
      <header className="flex min-h-[56px] shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-card py-2.5 pr-3 pl-4">
        <WorkTile kind={work.kind} size={26} />
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          {works.length > 1 ? (
            <Select
              value={work.id}
              options={works.map((w) => ({
                value: workOf(w.href)!.id,
                label: workOf(w.href)!.id === work.id ? name : w.name || w.kind,
                hint: w.kind,
              }))}
              onChange={(id) => onPick(works.find((w) => workOf(w.href)!.id === id)!.href)}
              ariaLabel="Created in this chat"
              down
              menuWidth={280}
              className="min-h-8 max-w-full rounded-sm px-2 text-[14px] font-semibold text-ink hover:bg-hover focus-visible:shadow-focus"
            />
          ) : (
            <h2 className="min-w-0 text-[14px] font-semibold break-words text-ink">
              {name}
            </h2>
          )}
          {label ? (
            <Badge tone={tone} dot>
              {label}
            </Badge>
          ) : null}
        </span>
        <span className="flex flex-wrap items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => navigate(editHref(made.href, !!it && !draft))}
          >
            {it?.kind === "email" && !draft ? "Open" : "Edit"}
          </Button>
          <IconButton label="Close preview" onClick={onClose}>
            <X size={15} />
          </IconButton>
        </span>
      </header>
      <div className="min-h-0 flex-1 overflow-auto p-4 @min-[900px]:p-6">
        {q.error && !it ? (
          <ErrorNote message={q.error} onRetry={q.reload} />
        ) : !q.loaded && !it ? (
          <Loading />
        ) : !it ? (
          <ErrorNote message={`This ${work.kind} no longer exists.`} />
        ) : it.kind === "form" ? (
          <div className="keep-light anim-rise-sm mx-auto w-full max-w-[760px] overflow-hidden rounded-xl bg-white shadow-rest">
            {/* A Studio page is drawn once and kept (lib/forms/element.ts), so one Tia changed is drawn anew. */}
            <FormPreview key={it.form.page ? `${it.form.page.html}\n${it.form.page.css}` : "steps"} form={it.form} logo={it.logo} />
          </div>
        ) : (
          <MailShown row={it.row} kits={it.kits} name={name} />
        )}
      </div>
    </section>
  );
}

/** The email as it arrives: its subject and preview text, then the email. */
function MailShown({ row, kits, name }: { row: CanvasRow; kits: CanvasKit[]; name: string }) {
  const html = useMemo(() => previewHtml(row, kits), [row, kits]);
  return (
    <div className="anim-rise-sm mx-auto w-full max-w-[640px] overflow-hidden rounded-xl bg-card shadow-rest">
      {row.subject ? (
        <div className="flex min-w-0 flex-col gap-0.5 border-b border-line px-4 py-3">
          <p className="text-[14px] font-semibold break-words text-ink">{row.subject}</p>
          {row.preheader ? <p className="text-[13px] break-words text-muted">{row.preheader}</p> : null}
        </div>
      ) : null}
      <div className="keep-light bg-white">
        <ScaledMail html={html} title={name} />
      </div>
    </div>
  );
}
