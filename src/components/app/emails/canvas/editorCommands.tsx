"use client";

// What ⌘K finds in the email editor (docs/email-editor-framer.md): every block and ready-made section, every part of the
// picked email, the emails beside it, and what the editor can do, each with its keys.

import { useState } from "react";
import { CommandBar, type Command } from "../../CommandBar";
import type { Layer } from "@/lib/design/email/tree";
import { KIND_LABEL } from "@/lib/design/email/tree";
import { READY_SECTIONS } from "@/lib/design/email/sections";
import type { Client } from "@/lib/design/props";
import { Devices, Layers, Mail, Monitor, Moon, Phone, Plus, Redo, Undo, Eye, Fit } from "../../../Icons";
import { actionGlyph } from "../../actionIcons";
import { BASICS, COLUMNS, MORE, WIDGET_ITEMS, type AddItem } from "./AddPanel";
import type { ViewMode } from "./boards";
import { MAIL_APPS } from "./TopBar";

export type Act = { label: string; keys?: string; run: () => void; icon?: React.ReactNode };

export type EditorOptions = {
  canAdd: boolean;
  components: { id: string; name: string }[];
  onAdd: (item: AddItem) => void;
  tree: Layer | null;
  onPart: (id: string) => void;
  emails: { id: string; name: string }[];
  onEmail: (id: string) => void;
  onMode: (m: ViewMode) => void;
  onDark?: () => void;
  onClient: (c: Client | null) => void;
  onFit: () => void;
  onPanel: (p: "layers" | "insert" | "tia") => void;
  undo?: () => void;
  redo?: () => void;
  /** What can be done to the picked part or email now. */
  acts: Act[];
};

/** ⌘K, over the editor. Its list is made as it opens. */
export function EditorSearch({ options, onClose }: { options: () => EditorOptions; onClose: () => void }) {
  const [commands] = useState(() => editorCommands(options()));
  return <CommandBar placeholder="Search blocks, elements and actions" onClose={onClose} commands={commands} />;
}

function editorCommands(o: EditorOptions): Command[] {
  const out: Command[] = [];
  const add = (group: string, a: Act, id: string, searchOnly = false) => out.push({ id, group, label: a.label, icon: a.icon ?? actionGlyph(a.label, 14) ?? undefined, run: a.run, ...(a.keys ? { keys: a.keys } : {}), ...(searchOnly ? { searchOnly: true } : {}) });
  o.acts.forEach((a, i) => add("Actions", a, `act:${i}`));
  if (o.canAdd) {
    const items: [AddItem, boolean][] = [
      ...BASICS.map((x): [AddItem, boolean] => [x, false]),
      ...[...COLUMNS, ...MORE, ...WIDGET_ITEMS].map((x): [AddItem, boolean] => [x, true]),
      ...o.components.map((c): [AddItem, boolean] => [{ kind: "component", key: `cmp:${c.id}`, label: c.name, componentId: c.id }, true]),
    ];
    for (const [x, more] of items) add("Insert", { label: x.label, icon: <Plus size={14} />, run: () => o.onAdd(x) }, `add:${x.key}`, more);
    for (const r of READY_SECTIONS) add("Sections", { label: r.name, icon: <Plus size={14} />, run: () => o.onAdd({ kind: "ready", key: `r:${r.id}`, label: r.name, ready: r }) }, `ready:${r.id}`, true);
  }
  const walk = (l: Layer) => {
    if (l.id !== "email") add("Parts", { label: l.words && l.kind !== "column" ? `${KIND_LABEL[l.kind]}: ${l.words}` : l.kind === "column" ? `Column ${l.words}` : KIND_LABEL[l.kind], icon: <Layers size={14} />, run: () => o.onPart(l.id) }, `part:${l.id}`, true);
    l.children.forEach(walk);
  };
  if (o.tree) walk(o.tree);
  if (o.emails.length > 1) for (const e of o.emails) add("Emails", { label: e.name, icon: <Mail size={14} />, run: () => o.onEmail(e.id) }, `email:${e.id}`);
  add("View", { label: "Desktop and mobile", icon: <Devices size={14} />, run: () => o.onMode("both") }, "view:both");
  add("View", { label: "Desktop", icon: <Monitor size={14} />, run: () => o.onMode("desktop") }, "view:desktop");
  add("View", { label: "Phone", icon: <Phone size={14} />, run: () => o.onMode("phone") }, "view:phone");
  if (o.onDark) add("View", { label: "Light or dark", icon: <Moon size={14} />, run: o.onDark }, "view:dark");
  add("View", { label: "Zoom to fit", keys: "⇧1", icon: <Fit size={14} />, run: o.onFit }, "view:fit");
  for (const a of MAIL_APPS) add("Preview as", { label: a.label, icon: <Eye size={14} />, run: () => o.onClient(a.id) }, `app:${a.id ?? "none"}`, true);
  add("Panels", { label: "Layers", icon: <Layers size={14} />, run: () => o.onPanel("layers") }, "panel:layers");
  add("Panels", { label: "Insert", keys: "A", icon: <Plus size={14} />, run: () => o.onPanel("insert") }, "panel:insert");
  add("Panels", { label: "Ask Tia", run: () => o.onPanel("tia") }, "panel:tia");
  if (o.undo) add("Edit", { label: "Undo", keys: "⌘Z", icon: <Undo size={14} />, run: o.undo }, "undo");
  if (o.redo) add("Edit", { label: "Redo", keys: "⇧⌘Z", icon: <Redo size={14} />, run: o.redo }, "redo");
  return out;
}
