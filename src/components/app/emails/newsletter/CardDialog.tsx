"use client";

// The edit box for a card in the writer (docs/transactional-newsletter-v4-plan.md K1): a widget's fields (from its
// entry in src/lib/design/email/widgets.ts), a video's address and picture, or an HTML block's code. Saves the block
// read through the same rules as the email doc, so the writer and the canvas always agree.

import { useState } from "react";
import { readBlock, type Block } from "@/lib/design/email/doc";
import { widgetDef, youtubeId } from "@/lib/design/email/widgets";
import { WidgetFields, type SnippetChoice } from "../../email/WidgetFields";
import { Button, Field, Input } from "../../ui";

type Props = Record<string, unknown>;
const HTML_ROWS = 10;
const BOX = "w-full resize-y rounded-md bg-card px-3 py-2 font-mono text-[12.5px] leading-relaxed text-ink shadow-input outline-none placeholder:text-faint";

/** The picture YouTube makes for a video, for a video with no picture of its own. */
export const youtubeThumb = (url: string) => {
  const id = youtubeId(url);
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : "";
};

export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: React.ReactNode; footer: React.ReactNode; wide?: boolean }) {
  return (
    <div className="anim-fade fixed inset-0 z-[85] flex items-start justify-center overflow-y-auto bg-scrim px-4 py-[10vh]" onMouseDown={onClose} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`anim-rise-sm w-full ${wide ? "max-w-2xl" : "max-w-md"} overflow-hidden rounded-2xl bg-card shadow-float`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex min-w-0 flex-col gap-4 p-6">
          <h2 className="text-[20px] leading-tight font-semibold tracking-[-0.02em] break-words">{title}</h2>
          {children}
        </div>
        <div className="flex flex-wrap justify-end gap-2 px-6 pb-5">{footer}</div>
      </div>
    </div>
  );
}

function VideoFields({ value, onChange }: { value: Props; onChange: (p: Props) => void }) {
  const s = (k: string) => (typeof value[k] === "string" ? (value[k] as string) : "");
  return (
    <>
      <Field label="Video address">
        <Input autoFocus value={s("url")} placeholder="https://youtu.be/…" onChange={(e) => onChange({ ...value, url: e.target.value, thumb: s("thumb") || youtubeThumb(e.target.value) })} />
      </Field>
      <Field label="Picture address">
        <Input value={s("thumb")} placeholder="https://…" onChange={(e) => onChange({ ...value, thumb: e.target.value })} />
      </Field>
      <Field label="Picture words">
        <Input value={s("alt")} placeholder="What the video shows" onChange={(e) => onChange({ ...value, alt: e.target.value })} />
      </Field>
    </>
  );
}

function HtmlFields({ value, onChange }: { value: Props; onChange: (p: Props) => void }) {
  return (
    <Field label="HTML">
      <textarea
        autoFocus
        rows={HTML_ROWS}
        spellCheck={false}
        value={typeof value.html === "string" ? value.html : ""}
        onChange={(e) => onChange({ ...value, html: e.target.value })}
        className={BOX}
      />
    </Field>
  );
}

const titleOf = (b: Block) => {
  if (b.type === "widget") return widgetDef(b.kind)?.label ?? "Block";
  return b.type === "video" ? "Video" : "HTML";
};

/** The block's props as the box edits them: a widget's props, or the block's own fields. */
const editable = (b: Block): Props => {
  if (b.type === "widget") return b.props;
  const { id: _id, type: _type, ...rest } = b as Block & Props;
  return rest;
};

export function CardDialog({ block, snippets, allowHtml, onSave, onClose }: { block: Block; snippets?: SnippetChoice[]; allowHtml: boolean; onSave: (b: Block) => void; onClose: () => void }) {
  const [value, setValue] = useState<Props>(() => editable(block));
  const raw = block.type === "widget" ? { id: block.id, type: "widget", kind: block.kind, props: value } : { ...value, id: block.id, type: block.type };
  const next = readBlock(raw, new Set(), allowHtml || block.type === "html");
  const missing = block.type === "video" && next?.type === "video" && !next.url;
  return (
    <Modal
      title={titleOf(block)}
      onClose={onClose}
      wide={block.type === "html" || (block.type === "widget" && block.kind === "columns")}
      footer={
        <>
          <Button variant="plain" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!next || missing} onClick={() => next && onSave(next)}>
            Save
          </Button>
        </>
      }
    >
      {block.type === "widget" ? <WidgetFields kind={block.kind} value={value} onChange={setValue} snippets={snippets} /> : null}
      {block.type === "video" ? <VideoFields value={value} onChange={setValue} /> : null}
      {block.type === "html" ? <HtmlFields value={value} onChange={setValue} /> : null}
    </Modal>
  );
}
