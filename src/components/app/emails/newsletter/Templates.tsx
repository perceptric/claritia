"use client";

// Post templates (docs/transactional-newsletter-v4-plan.md K3): the New post picker (Blank, the team's templates and
// the 12 starters, each a preview with a Preview button that opens it full size) and "Save as template" in the
// writer's ⋯ menu. Previews are built with the newsletter's brand kit, so every template shows in its colors and fonts.

import { useMemo, useState } from "react";
import { readEmailDoc, type EmailDoc } from "@/lib/design/email/doc";
import { STARTERS, starterDoc, templateDoc } from "@/lib/newsletters/templates";
import { kitsBrandFirst } from "@/lib/brand/workspaceKit";
import { FileText, MoreHorizontal, Plus, Trash } from "../../../Icons";
import { askConfirm } from "../../Dialogs";
import { toast } from "../../Toaster";
import { Button, ErrorNote, errorText, Field, IconButton, Input, invalidate, must, Segmented, useQuery, type ViewProps } from "../../ui";
import { buildDoc, filled, type CanvasKit } from "../canvas/preview";
import { Modal } from "./CardDialog";
import { blankPost } from "./doc";

type TemplateRow = { id: string; name: string; subject: string; doc: unknown; topic_id: string | null };
type Choice = { key: string; name: string; note: string; doc: EmailDoc; make: () => Promise<string>; remove?: () => Promise<void> };

const EMAIL_WIDTH = 600;
const CARD_SCALE = 0.34;
const CARD_HEIGHT = 216;
const FULL_HEIGHT = 720;
const templatesKey = (ws: string, topic: string) => `post_templates:${ws}:${topic}`;

function Thumb({ html }: { html: string }) {
  return (
    <div className="relative mx-auto overflow-hidden rounded-md bg-white shadow-rest" style={{ width: EMAIL_WIDTH * CARD_SCALE, height: CARD_HEIGHT }}>
      {html ? (
        <iframe
          title="Template preview"
          srcDoc={html}
          sandbox=""
          tabIndex={-1}
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 origin-top-left border-0 bg-white"
          style={{ width: EMAIL_WIDTH, height: CARD_HEIGHT / CARD_SCALE, transform: `scale(${CARD_SCALE})` }}
        />
      ) : null}
    </div>
  );
}

function Card({ c, html, busy, onPick, onPreview, onRemove }: { c: Choice; html: string; busy: boolean; onPick: () => void; onPreview: () => void; onRemove?: () => void }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-xl bg-paper p-3">
      <button type="button" onClick={onPick} disabled={busy} className="press flex min-w-0 flex-col gap-2 text-left disabled:opacity-60" aria-label={`Start from ${c.name}`}>
        <Thumb html={html} />
        <span className="text-[13.5px] font-medium break-words text-ink">{c.name}</span>
        {c.note ? <span className="text-[12.5px] break-words text-muted">{c.note}</span> : null}
      </button>
      <div className="flex flex-wrap items-center gap-1">
        <Button size="sm" variant="ghost" onClick={onPreview}>
          Preview
        </Button>
        {onRemove ? <IconButton label={`Delete ${c.name}`} onClick={onRemove}>{<Trash size={14} />}</IconButton> : null}
      </div>
    </div>
  );
}

/** The New post picker. `open` makes the chosen post; the hook in Shell.tsx opens it in the writer. */
export function PostPicker({ sb, ws, topicId, onMade, onClose }: Pick<ViewProps, "sb" | "ws"> & { topicId: string; onMade: (id: string) => void; onClose: () => void }) {
  const kits = useQuery(`email_canvas_kits:${ws.id}`, async () => (must(await kitsBrandFirst(sb, ws.id, "id, tokens, logo_url, design")) ?? []) as CanvasKit[]);
  const team = useQuery(templatesKey(ws.id, topicId), async () => {
    const r = await sb.from("emails").select("id, name, subject, doc, topic_id").eq("workspace_id", ws.id).eq("kind", "template").neq("status", "archived").order("updated_at", { ascending: false });
    return ((must(r) ?? []) as TemplateRow[]).filter((t) => !t.topic_id || t.topic_id === topicId);
  });
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [full, setFull] = useState<Choice | null>(null);
  const fromDoc = async (doc: EmailDoc) => must(await sb.rpc("publication_issue_new", { p_topic: topicId, p_doc: doc })) as string;
  const blank: Choice = { key: "blank", name: "Blank", note: "", doc: blankPost(), make: () => fromDoc(blankPost()) };
  const teamChoices: Choice[] = (team.data ?? []).map((t) => ({
    key: t.id,
    name: t.name,
    note: t.topic_id ? "This newsletter" : "Every newsletter",
    doc: readEmailDoc(t.doc, { allowHtml: true }),
    make: async () => must(await sb.rpc("publication_issue_from", { p_topic: topicId, p_template: t.id })) as string,
    remove: async () => void must(await sb.rpc("post_template_delete", { p_ws: ws.id, p_id: t.id })),
  }));
  const starters: Choice[] = useMemo(() => STARTERS.map((s) => ({ key: s.id, name: s.name, note: "", doc: starterDoc(s), make: () => fromDoc(starterDoc(s)) })), []); // eslint-disable-line react-hooks/exhaustive-deps
  const htmlOf = (c: Choice) => (kits.data ? filled(buildDoc(c.doc, kits.data)) : "");
  const pick = async (c: Choice) => {
    setBusy(c.key);
    setError("");
    try {
      onMade(await c.make());
    } catch (e) {
      setError(errorText(e));
      setBusy("");
    }
  };
  const remove = async (c: Choice) => {
    if (!c.remove || !(await askConfirm(`Delete "${c.name}"?`, { body: "Posts made from it stay as they are.", ok: "Delete", danger: true }))) return;
    try {
      await c.remove();
      invalidate(templatesKey(ws.id, topicId));
      team.reload();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const grid = (list: Choice[]) => (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(228px,1fr))] gap-3">
      {list.map((c) => (
        <Card key={c.key} c={c} html={htmlOf(c)} busy={!!busy} onPick={() => void pick(c)} onPreview={() => setFull(c)} onRemove={c.remove ? () => void remove(c) : undefined} />
      ))}
    </div>
  );
  if (full)
    return (
      <Modal
        title={full.name}
        wide
        onClose={() => setFull(null)}
        footer={
          <>
            <Button variant="plain" onClick={() => setFull(null)}>
              Back
            </Button>
            <Button busy={busy === full.key} onClick={() => void pick(full)}>
              Use this
            </Button>
          </>
        }
      >
        <div className="overflow-hidden rounded-xl bg-white shadow-rest">
          <iframe title={`${full.name} preview`} srcDoc={htmlOf(full)} sandbox="" className="block w-full border-0 bg-white" style={{ height: FULL_HEIGHT }} />
        </div>
      </Modal>
    );
  return (
    <Modal
      title="New post"
      wide
      onClose={onClose}
      footer={
        <Button variant="plain" onClick={onClose}>
          Cancel
        </Button>
      }
    >
      <ErrorNote message={error} onClose={() => setError("")} />
      <div className="flex max-h-[60vh] min-w-0 flex-col gap-5 overflow-y-auto pr-1">
        <button type="button" onClick={() => void pick(blank)} disabled={!!busy} className="press flex min-w-0 items-center gap-3 rounded-xl bg-paper px-4 py-3 text-left hover:bg-hover disabled:opacity-60">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-sm bg-card text-body shadow-chip">
            <Plus size={16} />
          </span>
          <span className="text-[14px] font-medium text-ink">Blank post</span>
        </button>
        {teamChoices.length ? (
          <section className="flex flex-col gap-2">
            <h3 className="text-[12.5px] font-medium text-muted">Your templates</h3>
            {grid(teamChoices)}
          </section>
        ) : null}
        <section className="flex flex-col gap-2">
          <h3 className="text-[12.5px] font-medium text-muted">Starters</h3>
          {grid(starters)}
        </section>
      </div>
    </Modal>
  );
}

type Keep = "text" | "layout";
type Scope = "topic" | "all";

/** "Save as template" from the writer: a name, and whether to keep the words or only the layout. */
export function SaveTemplateDialog({ sb, ws, topicId, read, onClose }: Pick<ViewProps, "sb" | "ws"> & { topicId: string; read: () => Promise<{ subject: string; preheader: string; doc: EmailDoc }>; onClose: () => void }) {
  const [name, setName] = useState("");
  const [keep, setKeep] = useState<Keep>("text");
  const [scope, setScope] = useState<Scope>("topic");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const now = await read();
      const words = keep === "text";
      must(
        await sb.rpc("post_template_save", {
          p_ws: ws.id,
          p_topic: scope === "topic" ? topicId : null,
          p_name: name,
          p_subject: words ? now.subject : "",
          p_preheader: words ? now.preheader : "",
          p_doc: templateDoc(now.doc, words),
        }),
      );
      invalidate(templatesKey(ws.id, topicId));
      toast("Template saved");
      onClose();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  return (
    <Modal
      title="Save as template"
      onClose={onClose}
      footer={
        <>
          <Button variant="plain" onClick={onClose}>
            Cancel
          </Button>
          <Button busy={busy} disabled={!name.trim()} onClick={() => void save()}>
            Save
          </Button>
        </>
      }
    >
      <ErrorNote message={error} onClose={() => setError("")} />
      <Field label="Name">
        <Input autoFocus value={name} maxLength={120} placeholder="Weekly roundup" onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Keep">
        <Segmented
          value={keep}
          onChange={setKeep}
          options={[
            { value: "text", label: "Words and layout" },
            { value: "layout", label: "Layout only" },
          ]}
        />
      </Field>
      <Field label="Use in">
        <Segmented
          value={scope}
          onChange={setScope}
          options={[
            { value: "topic", label: "This newsletter" },
            { value: "all", label: "Every newsletter" },
          ]}
        />
      </Field>
    </Modal>
  );
}

/** The writer's ⋯ menu. */
export function PostMenu({ onSaveTemplate }: { onSaveTemplate: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <IconButton label="More" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <MoreHorizontal size={16} />
      </IconButton>
      {open ? (
        <>
          <div className="fixed inset-0 z-40" onMouseDown={() => setOpen(false)} />
          <div role="menu" className="anim-rise-sm absolute top-10 right-0 z-50 flex w-52 flex-col rounded-xl bg-card p-1.5 shadow-float">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onSaveTemplate();
              }}
              className="flex items-center gap-2 rounded-sm px-2.5 py-2 text-left text-[13.5px] text-ink hover:bg-hover"
            >
              <FileText size={14} /> Save as template
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}
