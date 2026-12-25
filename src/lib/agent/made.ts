// What Tia made or changed in a reply (docs/tia-everywhere.md, What Tia made): the tools say it, the chat shows it as a
// card or a link, and a form or an email also opens beside the chat. Pure, so the server, the app and the tests share it.

import { APP_URL } from "../site.ts";

/** Something a tool made or changed: `href` is its page in the app ("/forms/<id>"). */
export type Made = { verb: string; kind: string; name: string; href: string };
/** A form or an email: what the chat can draw beside itself. */
export type Work = { kind: "form" | "email"; id: string };

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const WORK = new RegExp(`^/(forms|emails/campaigns)/(${UUID})(?=$|[/?#])`);
const ENDS_IN_ID = new RegExp(`/${UUID}$`);
/** A bare address in a line of words. */
export const ADDRESS = /https?:\/\/[^\s<>()[\]"'`*]+/g;
/** What ends a sentence after an address isn't part of it. */
const TAIL = /[.,;:!?]+$/;

export const formMade = (verb: string, f: { id: string; name: string }): Made => ({ verb, kind: "Form", name: f.name, href: `/forms/${f.id}` });
export const emailMade = (verb: string, e: { id: string; name: string }): Made => ({ verb, kind: "Email", name: e.name, href: `/emails/campaigns/${e.id}` });

/** The form or email a page of the app is about, or null for any other page. */
export function workOf(href: string): Work | null {
  const m = WORK.exec(href);
  return m ? { kind: m[1] === "forms" ? "form" : "email", id: m[2]! } : null;
}

/** Where it's edited: a form's own page, a draft email's Design. A sent email opens on its own page. */
export function editHref(href: string, sent = false): string {
  const work = workOf(href);
  return work?.kind === "email" && !sent ? `/emails/campaigns/${work.id}/design` : href;
}

/** An address of the app itself as a page in it ("/forms/<id>"), or null when it leads anywhere else. */
export function appHref(url: string): string | null {
  if (!url.startsWith(APP_URL)) return null;
  const path = url.slice(APP_URL.length);
  return /^\/(?![/\\])/.test(path) ? path : null;
}

/** An address in a line of words, without the full stop after it. */
export const trimAddress = (raw: string) => raw.replace(TAIL, "");

/** One entry for each thing: made, then changed in the same reply, is still "Made", under its newest name. */
export function mergeMade(list: Made[]): Made[] {
  const out: Made[] = [];
  for (const m of list) {
    // Only an address that ends in its id is one thing: every note shares /campaigns/notes.
    const at = ENDS_IN_ID.test(m.href) ? out.findIndex((x) => x.href === m.href) : -1;
    if (at < 0) out.push(m);
    else out[at] = { ...m, verb: m.verb === "Changed" ? out[at]!.verb : m.verb, name: m.name || out[at]!.name };
  }
  return out;
}

type Said = { role: string; text: string; made?: Made[] };

/** What a reply made. One from before the tools said so is read from the addresses in its words, with no name. */
export function madeIn(m: Said): Made[] {
  if (m.role !== "assistant") return [];
  if (m.made?.length) return m.made;
  const found = [...m.text.matchAll(ADDRESS)].flatMap(([raw]) => {
    const work = workOf(appHref(trimAddress(raw)) ?? "");
    return work ? [(work.kind === "form" ? formMade : emailMade)("", { id: work.id, name: "" })] : [];
  });
  return mergeMade(found);
}

/** Every form and email in a chat, newest first, once each, under the newest name it had. */
export function worksIn(messages: Said[]): Made[] {
  const seen = new Map<string, Made>();
  for (const m of messages.flatMap(madeIn).reverse()) {
    const id = workOf(m.href)?.id;
    if (!id) continue;
    const had = seen.get(id);
    if (!had) seen.set(id, m);
    else if (!had.name && m.name) seen.set(id, { ...had, name: m.name });
  }
  return [...seen.values()];
}
