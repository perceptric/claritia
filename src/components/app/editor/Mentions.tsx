"use client";

// `@` in a page: Tia first, then teammates. A pick is stored as a mention node with the person's id and name.

import Mention from "@tiptap/extension-mention";
import { PluginKey } from "@tiptap/pm/state";
import { AiAvatar } from "../Ai";
import { PersonAvatar } from "../people";
import { FloatMenu, matches, MenuHead, MenuRow, suggestRender, useMenuKeys, type Bridge, type SuggestOpen } from "./menu";
import type { EditorPerson } from "./types";

const AVATAR = 20;

/** The mention node with `@` wired to the bridge; `MentionMenu` draws the list. */
export function mentions(bridge: Bridge) {
  return Mention.configure({
    HTMLAttributes: { class: "doc-mention" },
    renderText: ({ node }) => `@${node.attrs.label ?? node.attrs.id}`,
    renderHTML: ({ options, node }) => ["span", { ...options.HTMLAttributes, "data-type": "mention", "data-id": node.attrs.id, "data-label": node.attrs.label }, `@${node.attrs.label ?? node.attrs.id}`],
    suggestion: { char: "@", pluginKey: new PluginKey("mention"), items: () => [], render: suggestRender(bridge) },
  });
}

/** Tia first, then everyone else in the order given. */
export function peopleOrder(people: EditorPerson[]): EditorPerson[] {
  return [...people.filter((p) => p.tia), ...people.filter((p) => !p.tia)];
}

export function MentionMenu({ open, people, bridge }: { open: SuggestOpen; people: EditorPerson[]; bridge: Bridge }) {
  const rows = peopleOrder(people).filter((p) => matches(open.query, p.label));
  const pick = (i: number) => {
    const p = rows[i];
    if (p) open.command({ id: p.id, label: p.label });
  };
  const [at, setAt] = useMenuKeys(bridge, rows.length, pick, open.query);
  return (
    <FloatMenu rect={open.rect} label="People">
      <MenuHead first>People</MenuHead>
      {rows.map((p, i) => (
        <MenuRow key={p.id} icon={p.tia ? <AiAvatar size={AVATAR} /> : <PersonAvatar photo={p.photo} label={p.label} size={AVATAR} />} label={p.label} tile={false} active={i === at} onPick={() => pick(i)} onHover={() => setAt(i)} />
      ))}
      {rows.length ? null : <div className="px-2 py-2 text-muted">No results</div>}
    </FloatMenu>
  );
}
