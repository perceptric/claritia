"use client";

// Email › Brand › Snippets (docs/transactional-newsletter-v4-plan.md K2): saved parts a post reuses. A block snippet is
// blocks (a sign-off, a sponsor note) placed with /snippet as a linked block: editing it changes every unsent post, and a
// sent post keeps it as it was. An inline snippet is a line in the snippet language ({{first_name | "there"}},
// {% if plan == "paid" %}…{% endif %}), checked by src/lib/emails/snippets.ts as you type, with a preview for a sample
// reader. The list shows each one's kind, how many unsent posts use it and when it last changed.

import { useEffect, useMemo, useRef, useState } from "react";
import { readEmailDoc, type Block } from "@/lib/design/email/doc";
import { parseSnippet, renderSnippet } from "@/lib/emails/snippets";
import { docToPage, pageToBlocks } from "@/lib/newsletters/writerDoc";
import { escapeAttr, safeHref } from "@/lib/design/email/html";
import { Copy, Plus } from "../../Icons";
import { askText } from "../Dialogs";
import { toast } from "../Toaster";
import { ToolIntro } from "../ToolIntro";
import { Badge, Button, ErrorNote, errorText, Field, Input, invalidate, Loading, must, Page, Segmented, Td, Th, timeAgo, useQuery, type ViewProps } from "../ui";
import { Modal } from "./newsletter/CardDialog";
import { domNodes } from "./newsletter/PostEditor";

type Kind = "block" | "inline";
type Row = { id: string; name: string; kind: Kind; doc: { blocks?: unknown[] } | null; text: string | null; archived_at: string | null; updated_at: string; used: number };

const FULL_WIDTH = 100;
const KIND_LABEL: Record<Kind, string> = { block: "Block", inline: "Inline" };
const NEW_TITLE: Record<Kind, string> = { block: "New block snippet", inline: "New inline snippet" };
const TEXT_ROWS = 5;
const listKey = (ws: string) => `snippet_list:${ws}`;
const SAMPLES: { label: string; vars: Record<string, string> }[] = [
  { label: "Ada, paid, tagged vip", vars: { first_name: "Ada", last_name: "Lovelace", email: "ada@example.com", plan: "paid", tags: "vip" } },
  { label: "No name, free", vars: { email: "reader@example.com", plan: "free", tags: "" } },
];
const BOX = "w-full resize-y rounded-md bg-card px-3 py-2 font-mono text-[13px] leading-relaxed text-ink shadow-input outline-none placeholder:text-faint";

const blocksDoc = (blocks: unknown[]) => readEmailDoc({ v: 1, sections: [{ id: "snip", columns: [{ id: "col", width: FULL_WIDTH, blocks }] }] });

type Tool = { label: string; text: string; cmd: string; value?: string };
const TOOLS: Tool[] = [
  { label: "Bold", text: "B", cmd: "bold" },
  { label: "Italic", text: "I", cmd: "italic" },
  { label: "Heading", text: "H2", cmd: "formatBlock", value: "h2" },
  { label: "Text", text: "Text", cmd: "formatBlock", value: "p" },
  { label: "Bulleted list", text: "List", cmd: "insertUnorderedList" },
  { label: "Link", text: "Link", cmd: "link" },
];

/** The block snippet's editable page: words, headings, lists and links, with a slim toolbar. */
function BlockPage({ initial, onChange }: { initial: unknown[]; onChange: (blocks: Block[]) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const was = useMemo(() => blocksDoc(initial), [initial]);
  useEffect(() => {
    if (ref.current) ref.current.innerHTML = docToPage(was) || "<p><br></p>";
  }, [was]);
  const read = () => onChange(ref.current ? pageToBlocks(domNodes(ref.current), was) : []);
  const exec = (cmd: string, value?: string) => {
    ref.current?.focus();
    document.execCommand(cmd, false, value);
    read();
  };
  const link = async () => {
    const sel = window.getSelection();
    const r = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
    const typed = (await askText("Link to", { placeholder: "https://", ok: "Add link" }))?.trim();
    const href = typed ? safeHref(typed) : null;
    if (!href || !r) return;
    ref.current?.focus();
    sel?.removeAllRanges();
    sel?.addRange(r);
    if (r.collapsed) exec("insertHTML", `<a href="${escapeAttr(href)}">${escapeAttr(typed ?? "")}</a>`);
    else exec("createLink", href);
  };
  const run = (t: Tool) => (t.cmd === "link" ? void link() : exec(t.cmd, t.value));
  return (
    <div className="flex flex-col gap-2">
      <div role="toolbar" aria-label="Formatting" className="flex flex-wrap gap-0.5 rounded-sm bg-card px-1 py-1 shadow-chip">
        {TOOLS.map((t) => (
          <button
            key={t.label}
            type="button"
            title={t.label}
            aria-label={t.label}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => run(t)}
            className="press inline-flex h-7 min-w-7 items-center justify-center rounded-sm px-2 text-[12.5px] font-semibold text-body hover:bg-hover hover:text-ink"
          >
            {t.text}
          </button>
        ))}
      </div>
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="Snippet"
        onInput={read}
        className="min-h-[140px] rounded-lg bg-card px-4 py-3 text-[15px] leading-relaxed text-ink shadow-input outline-none [&_a]:underline [&_h2]:text-[20px] [&_h2]:font-semibold [&_h3]:font-semibold [&_p]:my-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6"
      />
    </div>
  );
}

function InlinePreview({ text }: { text: string }) {
  const parsed = parseSnippet(text);
  if (!parsed.ok)
    return (
      <p role="alert" className="text-[13px] text-butter">
        {parsed.error}
      </p>
    );
  return (
    <dl className="flex flex-col gap-1.5 rounded-lg bg-paper px-3 py-2.5 text-[13px]">
      {SAMPLES.map((s) => (
        <div key={s.label} className="flex min-w-0 flex-wrap gap-x-3">
          <dt className="text-muted">{s.label}</dt>
          <dd className="min-w-0 break-words text-ink">{renderSnippet(parsed.nodes, s.vars) || "(nothing)"}</dd>
        </div>
      ))}
    </dl>
  );
}

function Editor({ sb, ws, row, kind, onClose, onSaved }: Pick<ViewProps, "sb" | "ws"> & { row: Row | null; kind: Kind; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(row?.name ?? "");
  const [text, setText] = useState(row?.text ?? 'Hi {{first_name | "there"}},');
  const initial = useMemo(() => (Array.isArray(row?.doc?.blocks) ? row!.doc!.blocks! : [{ type: "text", html: "<p>Thanks for reading.</p>" }]), [row]);
  const [blocks, setBlocks] = useState<Block[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const parsed = kind === "inline" ? parseSnippet(text) : null;
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const doc = kind === "block" ? { blocks: blocks ?? blocksDoc(initial).sections[0]?.columns[0]?.blocks ?? [] } : null;
      must(await sb.rpc("snippet_save", { p_ws: ws.id, p_id: row?.id ?? null, p_name: name, p_kind: kind, p_doc: doc, p_text: kind === "inline" ? text : null }));
      toast(row ? "Snippet saved" : "Snippet added");
      onSaved();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  return (
    <Modal
      title={row?.name ?? NEW_TITLE[kind]}
      wide
      onClose={onClose}
      footer={
        <>
          <Button variant="plain" onClick={onClose}>
            Cancel
          </Button>
          <Button busy={busy} disabled={!name.trim() || (parsed !== null && !parsed.ok)} onClick={() => void save()}>
            Save
          </Button>
        </>
      }
    >
      <ErrorNote message={error} onClose={() => setError("")} />
      <Field label="Name">
        <Input autoFocus value={name} maxLength={80} placeholder={kind === "block" ? "Sign-off" : "Greeting"} onChange={(e) => setName(e.target.value)} />
      </Field>
      {kind === "block" ? <BlockPage initial={initial} onChange={setBlocks} /> : null}
      {kind === "inline" ? (
        <>
          <Field label="Snippet">
            <textarea rows={TEXT_ROWS} spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} className={BOX} />
          </Field>
          <InlinePreview text={text} />
        </>
      ) : null}
    </Modal>
  );
}



export function SnippetsPage(props: ViewProps) {
  const { sb, ws, navigate } = props;
  const list = useQuery(listKey(ws.id), async () => (must(await sb.rpc("snippet_list", { p_ws: ws.id })) ?? []) as Row[]);
  const [show, setShow] = useState<"active" | "archived">("active");
  const [open, setOpen] = useState<{ row: Row | null; kind: Kind } | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const reload = () => {
    invalidate(listKey(ws.id));
    list.reload();
  };
  const act = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setError("");
    try {
      await fn();
      reload();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
    }
  };
  const back = { label: "Brand", onClick: () => navigate("emails", "brand") };
  const rows = (list.data ?? []).filter((r) => (show === "active") === !r.archived_at);
  const add = (
    <>
      <Button onClick={() => setOpen({ row: null, kind: "block" })}>
        <Plus size={14} /> Block snippet
      </Button>
      <Button variant="ghost" onClick={() => setOpen({ row: null, kind: "inline" })}>
        <Plus size={14} /> Inline snippet
      </Button>
    </>
  );
  const editor = open ? (
    <Editor
      sb={sb}
      ws={ws}
      row={open.row}
      kind={open.kind}
      onClose={() => setOpen(null)}
      onSaved={() => {
        setOpen(null);
        reload();
      }}
    />
  ) : null;
  if (!list.loaded) return <Loading />;
  if (list.error) return <ErrorNote message={list.error} onRetry={list.reload} />;
  if (!list.data?.length)
    return (
      <Page title="Snippets" back={back}>
        <ToolIntro title={"Write it once.\nUse it in every post."} lead="Save a sign-off or a greeting, then add it with /snippet. Change it here and every unsent post follows." action={add} sketch="cards" />
        {editor}
      </Page>
    );
  return (
    <Page title="Snippets" back={back} actions={add}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            value={show}
            onChange={(v) => setShow(v as "active" | "archived")}
            options={[
              { value: "active", label: "Active" },
              { value: "archived", label: "Archived" },
            ]}
          />
        </div>
        <ErrorNote message={error} onClose={() => setError("")} />
        {rows.length ? (
          <div className="overflow-x-auto rounded-xl bg-card shadow-rest">
            <table className="w-full min-w-[640px] text-[13.5px]">
              <thead>
                <tr>
                  <Th>Name</Th>
                  <Th>Kind</Th>
                  <Th>Used in</Th>
                  <Th>Last changed</Th>
                  <Th>
                    <span className="sr-only">Actions</span>
                  </Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-line">
                    <Td>
                      <button type="button" className="text-left font-medium break-words text-ink hover:underline" onClick={() => setOpen({ row: r, kind: r.kind })}>
                        {r.name}
                      </button>
                    </Td>
                    <Td>
                      <Badge>{KIND_LABEL[r.kind]}</Badge>
                    </Td>
                    <Td>{r.used === 1 ? "1 unsent post" : `${r.used} unsent posts`}</Td>
                    <Td>{timeAgo(r.updated_at)}</Td>
                    <Td>
                      <div className="flex flex-wrap justify-end gap-1">
                        <Button size="sm" variant="plain" busy={busy === `dup:${r.id}`} onClick={() => void act(`dup:${r.id}`, async () => void must(await sb.rpc("snippet_duplicate", { p_ws: ws.id, p_id: r.id })))}>
                          <Copy size={13} /> Duplicate
                        </Button>
                        <Button size="sm" variant="plain" busy={busy === `arc:${r.id}`} onClick={() => void act(`arc:${r.id}`, async () => void must(await sb.rpc("snippet_archive", { p_ws: ws.id, p_id: r.id, p_on: !r.archived_at })))}>
                          {r.archived_at ? "Restore" : "Archive"}
                        </Button>
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-[13.5px] text-muted">{show === "active" ? "No active snippets." : "No archived snippets."}</p>
        )}
      </div>
      {editor}
    </Page>
  );
}
