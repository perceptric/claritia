"use client";

// A piece or task of the campaign dropped into a page: a small chip in the line, with the piece's icon (or a check for
// a task), that opens the piece or task on a click. `sub` holds the piece's kind or the task's status.

import { mergeAttributes, Node } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import { ITEM_KINDS, type ItemKind } from "@/lib/campaigns/shape";
import { Branch, CalendarIcon, Check, FileText, FormIcon, ListIcon, Mail, Message } from "../../Icons";

export type CardKind = "piece" | "task";
export type CardAttrs = { kind: CardKind; id: string; label: string; sub: string };
export type CardOptions = { onOpen: (kind: CardKind, id: string) => void };

/** Ids of task cards still waiting for their task; they don't open. */
export const PENDING = "pending:";
const ICON = 13;
/** The same icons as the campaign page's pieces (KIND_ICON in CampaignPage.tsx). */
const PIECE_ICON: Record<ItemKind, React.ReactNode> = {
  email: <Mail size={ICON} />,
  social: <Message size={ICON} />,
  blog: <FileText size={ICON} />,
  form: <FormIcon size={ICON} />,
  page: <FileText size={ICON} />,
  workflow: <Branch size={ICON} />,
  meeting: <CalendarIcon size={ICON} />,
  other: <ListIcon size={ICON} />,
};

const isKind = (s: string): s is ItemKind => (ITEM_KINDS as readonly string[]).includes(s);

/** The icon of a card: its piece's kind, or a check for a task. */
export function cardIcon(kind: CardKind, sub: string): React.ReactNode {
  if (kind === "task") return <Check size={ICON} />;
  return isKind(sub) ? PIECE_ICON[sub] : <FileText size={ICON} />;
}

function CardView({ node, extension, selected }: ReactNodeViewProps) {
  const a = node.attrs as CardAttrs;
  const pending = a.id.startsWith(PENDING);
  const done = a.kind === "task" && a.sub === "done";
  const open = () => {
    if (!pending) (extension.options as CardOptions).onOpen(a.kind, a.id);
  };
  return (
    <NodeViewWrapper as="span" className="doc-card-wrap">
      <button
        type="button"
        contentEditable={false}
        onClick={open}
        disabled={pending}
        className={`doc-card mx-px inline-flex max-w-full items-center gap-1.5 rounded-sm bg-card px-1.5 align-baseline text-ink shadow-chip hover:bg-hover focus-visible:shadow-focus disabled:opacity-60 ${selected ? "shadow-focus" : ""}`}
      >
        <span className={`shrink-0 ${done ? "text-signal" : "text-muted"}`}>{cardIcon(a.kind, a.sub)}</span>
        <span className={`min-w-0 text-left font-medium break-words ${done ? "text-muted line-through" : ""}`}>{a.label || "Untitled"}</span>
      </button>
    </NodeViewWrapper>
  );
}

const textAttr = (name: string, fallback = "") => ({
  default: fallback,
  parseHTML: (el: HTMLElement) => el.getAttribute(`data-${name}`) ?? fallback,
  renderHTML: (attrs: Record<string, unknown>) => ({ [`data-${name}`]: String(attrs[name] ?? fallback) }),
});

export const CampaignCard = Node.create<CardOptions>({
  name: "campaignCard",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  draggable: true,
  addOptions() {
    return { onOpen: () => {} };
  },
  addAttributes() {
    return { kind: textAttr("kind", "piece"), id: textAttr("id"), label: textAttr("label"), sub: textAttr("sub") };
  },
  parseHTML() {
    return [{ tag: "span[data-campaign-card]" }];
  },
  renderHTML({ HTMLAttributes, node }) {
    return ["span", mergeAttributes({ "data-campaign-card": "" }, HTMLAttributes), String(node.attrs.label ?? "")];
  },
  renderText({ node }) {
    return String(node.attrs.label ?? "");
  },
  addNodeView() {
    return ReactNodeViewRenderer(CardView, { as: "span" });
  },
});
