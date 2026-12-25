// The campaign alert emails (docs/campaigns-notion-plan.md N5), sent by alerts_email on claritia-intel.
//   When Tia finishes on a campaign: one email per campaign that shows what she made (the first email or form drawn
//     small in the team's own brand), her note, everything with its date, and anything she's blocked on.
//   Mentions, assignments and approvals: one email per person.
// Pure, so tests/alertMail.test.ts and scripts/tips-previews.ts run it. The look is the getting-started emails'
// (src/lib/tips/mail.ts).

import type { Made } from "../agent/made.ts";
import { readEmailDoc, type Block } from "../design/email/doc.ts";
import { blockText } from "../design/email/compile.ts";
import { emailTokens } from "../design/email/look.ts";
import type { Tokens } from "../forms/brand.ts";
import type { MailParts } from "../forms/notify.ts";
import { isContent, type FieldType } from "../forms/schema.ts";
import { card, esc, FONT, INK, label, layout, LINE, MUTED, table, TEXT } from "../tips/mail.ts";
import { fillData } from "../workflows/merge.ts";
import { looksLikeEmail } from "./project.ts";
import { KIND_LABEL, type Alert, type ItemKind } from "./shape.ts";

type Task = { status: string; tia: boolean; note: string; made: Pick<Made, "kind" | "name" | "href">[] };
export type AlertRow = Pick<Alert, "kind" | "title" | "href"> & { plan?: { id: string; name: string } | null; task?: Task | null };
export type AlertGroup = { user_id: string; workspace_id: string; email: string; alerts: AlertRow[] };
/** `plan` is set on the email about what Tia did on one campaign. */
export type Digest = { user_id: string; workspace_id: string; email: string; plan: { id: string; name: string } | null; alerts: AlertRow[] };

/** What alert_works (245) reads for one campaign's email. */
export type Works = {
  timezone: string;
  emails: { id: string; name: string; subject: string; preheader: string | null; doc: unknown }[];
  forms: { id: string; name: string; draft: unknown; kit: string | null }[];
  items: { id: string; kind: ItemKind; title: string; channel: string; note: string; ref: string; goes_out: string | null }[];
  kits: { id: string; tokens: unknown; logo_url: string | null }[];
};

const isBlocked = (a: AlertRow) => a.kind === "mention" && a.task?.tia === true && a.task.status === "blocked";
const isTias = (a: AlertRow) => !!a.plan && (a.kind === "review" || isBlocked(a));

/** One email per campaign Tia worked on, and one per person for the rest, from every workspace together. */
export function digestsOf(groups: AlertGroup[]): Digest[] {
  const by = new Map<string, Digest>();
  for (const g of groups) {
    if (!g.email || !looksLikeEmail(g.email)) continue;
    for (const a of g.alerts) {
      const plan = isTias(a) ? a.plan! : null;
      const key = `${g.user_id}:${plan?.id ?? ""}`;
      const d = by.get(key) ?? { user_id: g.user_id, workspace_id: g.workspace_id, email: g.email, plan, alerts: [] };
      d.alerts.push(a);
      by.set(key, d);
    }
  }
  return [...by.values()];
}

// What Tia made ------------------------------------------------------------------------------------------------------

const ID_AT_END = /\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
const SHOWN = 8;
/** The campaign, its tasks, its brief and Tia's own notes aren't something to look at. */
const NOT_WORK = ["Campaign", "Task", "Brief", "Note"];

/** Everything these tasks made, once each. */
export function madeOf(alerts: AlertRow[]): Pick<Made, "kind" | "name" | "href">[] {
  const all = alerts.flatMap((a) => (Array.isArray(a.task?.made) ? a.task.made : [])).filter((m) => m?.href?.startsWith("/") && m.kind && !NOT_WORK.includes(m.kind));
  return [...new Map(all.map((m) => [m.href, m])).values()];
}

/** The ids alert_works takes. */
export function worksArgs(d: Digest) {
  const ids = (start: string) => madeOf(d.alerts).flatMap((m) => (m.href.startsWith(start) ? (ID_AT_END.exec(m.href)?.[1] ?? []) : []));
  return { p_ws: d.workspace_id, p_plan: d.plan!.id, p_emails: ids("/emails/campaigns/"), p_forms: ids("/forms/"), p_items: ids(`/campaigns/${d.plan!.id}/piece/`) };
}

type Piece = { kind: string; name: string; href: string; about: string; image: string; draw: string; at: string | null };

const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const list = (v: unknown) => (Array.isArray(v) ? (v as unknown[]) : []);
const words = (v: unknown) => (typeof v === "string" ? fillData(v, {}).replace(/\s+/g, " ").trim() : "");
const WEEKDAY: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" };
function dateWords(iso: string, tz: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  try {
    return at.toLocaleString("en-US", { ...WEEKDAY, timeZone: tz });
  } catch {
    return `${at.toLocaleString("en-US", { ...WEEKDAY, timeZone: "UTC" })} UTC`;
  }
}

/** Words up to about `max`, ended at a sentence, so nothing is cut mid-line. */
export function sentences(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf(".\n"), cut.lastIndexOf("! "));
  return end > 0 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

/** Tia's note as plain words: no markdown, no addresses, and not her list of what she made (the email shows it). */
export const noteWords = (note: string) =>
  note
    .replace(/\nMade: [^\n]*$/, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|__|`/g, "")
    .replace(/^\s*(?:#+|[-*])\s+/gm, "")
    .replace(/\s*\(?https?:\/\/[^\s)]+\)?/g, "")
    .replace(/[ \t]+/g, " ")
    .trim();

const pill = (text: string, t: Tokens) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:16px"><tr><td bgcolor="${t.buttonBg}" style="background:${t.buttonBg};border-radius:${Math.min(t.buttonRadius, 99)}px;padding:9px 18px;font-family:${FONT};font-size:13px;line-height:18px;font-weight:600;color:${t.buttonText}">${esc(text)}</td></tr></table>`;
const pictureFrame = (top: string, inner: string, t: Tokens) =>
  card(`${top}<div style="padding:18px 20px 22px;background:${t.background};border-radius:${top ? "0 0 15px 15px" : "15px"}">${inner}</div>`, "0");

/** Shorter than this is a label, not a sentence. */
const LINE_MIN = 25;

/** The email drawn small: its subject line, then its picture, heading, first words and button in the brand's colors. */
function drawEmail(e: Works["emails"][number], kits: Works["kits"]): { draw: string; image: string } {
  const doc = readEmailDoc(e.doc ?? {}, { allowHtml: false });
  const kit = kits.find((k) => k.id === doc.kitId) ?? kits[0];
  const t = emailTokens(kit?.tokens);
  const blocks: Block[] = doc.sections.flatMap((s) => s.columns.flatMap((c) => c.blocks));
  const find = <K extends Block["type"]>(type: K) => blocks.find((b) => b.type === type) as Extract<Block, { type: K }> | undefined;
  const image = (blocks.find((b) => b.type === "image" && b.src) as { src: string } | undefined)?.src ?? "";
  const heading = words(find("heading")?.text);
  // The first real sentence: a one-word label over the heading isn't one.
  const text = blocks.flatMap((b) => (b.type === "text" ? [words(blockText(b))] : [])).find((x) => x.length >= LINE_MIN && !/^(hi|hello|dear)\b[^.]*,$/i.test(x));
  const line = text ? sentences(text, 150) : "";
  const button = words(find("button")?.label);
  const pre = words(e.preheader);
  const draw = pictureFrame(
    `<div style="padding:14px 20px;border-bottom:1px solid ${LINE}"><p style="margin:0;font-family:${FONT};font-size:14px;line-height:20px;font-weight:600;color:${INK}">${esc(words(e.subject) || e.name)}</p>${pre ? `<p style="margin:1px 0 0;font-family:${FONT};font-size:13px;line-height:19px;color:${MUTED}">${esc(pre)}</p>` : ""}</div>`,
    (image ? `<img src="${esc(image)}" width="416" alt="" style="display:block;width:100%;height:auto;max-height:180px;object-fit:cover;border:0;border-radius:10px;margin:0 0 16px">` : "") +
      (heading ? `<p style="margin:0;font-family:${FONT};font-size:20px;line-height:26px;font-weight:600;letter-spacing:-0.02em;color:${t.text}">${esc(heading)}</p>` : "") +
      (line ? `<p style="margin:8px 0 0;font-family:${FONT};font-size:14px;line-height:21px;color:${t.muted}">${esc(line)}</p>` : "") +
      (button ? pill(button, t) : ""),
    t,
  );
  return { draw: image || heading || line ? draw : "", image };
}

/** The form drawn small: its title, first two questions and button. */
function drawForm(f: Works["forms"][number], kits: Works["kits"]): { draw: string; questions: number } {
  const d = obj(f.draft);
  const t = emailTokens((kits.find((k) => k.id === f.kit) ?? kits[0])?.tokens);
  const fields = list(d.steps).flatMap((s) => list(obj(s).fields)).map(obj).filter((x) => x.type !== "hidden" && !isContent(x.type as FieldType) && words(x.label));
  const box = (x: Record<string, unknown>) =>
    `<p style="margin:14px 0 5px;font-family:${FONT};font-size:13px;line-height:18px;font-weight:500;color:${t.text}">${esc(words(x.label))}</p><div style="height:36px;border:1px solid ${t.border};border-radius:${Math.min(t.radius, 18)}px;background:${t.inputBg}">&nbsp;</div>`;
  const draw = pictureFrame(
    "",
    `<p style="margin:0;font-family:${FONT};font-size:20px;line-height:26px;font-weight:600;letter-spacing:-0.02em;color:${t.text}">${esc(words(d.title) || f.name)}</p>` + fields.slice(0, 2).map(box).join("") + pill(words(obj(d.submit).label) || "Submit", t),
    t,
  );
  return { draw: fields.length ? draw : "", questions: fields.length };
}

/** Everything Tia made for one email, drawn from what the database has now. */
function piecesOf(d: Digest, w: Works | null): Piece[] {
  const idOf = (m: { href: string }) => ID_AT_END.exec(m.href)?.[1] ?? "";
  const made = madeOf(d.alerts);
  const ids = new Set(made.map(idOf));
  // A calendar piece for an email or form she also made is the same thing: it only gives the date.
  const twin = (m: { href: string }) => !!w?.items.some((i) => i.id === idOf(m) && !!i.ref && ids.has(i.ref));
  return made.filter((m) => !twin(m)).map((m) => {
    const id = idOf(m);
    const item = w?.items.find((i) => i.id === id || (!!id && i.ref === id));
    const p: Piece = { kind: m.kind, name: m.name || item?.title || m.kind, href: m.href, about: "", image: "", draw: "", at: item?.goes_out ?? null };
    const email = w?.emails.find((e) => e.id === id);
    const form = w?.forms.find((f) => f.id === id);
    if (email) return { ...p, name: words(email.name) || p.name, ...drawEmail(email, w!.kits) };
    if (form) {
      const { draw, questions } = drawForm(form, w!.kits);
      return { ...p, name: form.name || p.name, draw, about: questions ? `${questions} ${questions === 1 ? "question" : "questions"}` : "" };
    }
    return p;
  });
}

// The words and the layout -------------------------------------------------------------------------------------------

const MANY: Record<string, string> = { Email: "emails", Form: "forms", "Social post": "social posts", "Landing page": "landing pages", Workflow: "workflows", Doc: "docs" };
const NUMBERS = ["", "a", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
/** "Two emails and a form", or "" when there's nothing to count. */
export function countWords(kinds: string[]): string {
  const known = kinds.map((k) => (MANY[k] ? k : "Other"));
  const parts = [...new Set(known)].map((k) => {
    const c = known.filter((x) => x === k).length;
    const one = k === "Other" ? "another piece" : (KIND_WORDS_ONE[k] ?? k.toLowerCase());
    return c === 1 ? (k === "Other" ? one : `${/^[aeiou]/.test(one) ? "an" : "a"} ${one}`) : `${NUMBERS[c] ?? c} ${MANY[k] ?? "other pieces"}`;
  });
  const said = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : (parts[0] ?? "");
  return said ? said[0]!.toUpperCase() + said.slice(1) : "";
}
const KIND_WORDS_ONE: Record<string, string> = Object.fromEntries(Object.values(KIND_LABEL).map((k) => [k, k.toLowerCase()]));

const ICONS: Record<string, string> = { Email: "chat", Form: "list", "Social post": "globe", "Landing page": "page", Workflow: "swap", Doc: "page" };
const SUBJECT_MAX = 200;
const NOTE_MAX = 420;
const FOOT = "You're receiving this email because you're part of this campaign on Claritia.";
const TIA_SAYS = 3;

/** "https://app.tryclaritia.com//" → "https://app.tryclaritia.com". */
const trimSlashes = (s: string): string => (s.endsWith("/") ? trimSlashes(s.slice(0, -1)) : s);
const linkTo = (root: string) => (href: string) => `${root}${href.startsWith("/") ? href : `/${href}`}`;

/** A small tile, then a name with a line under it, and where it opens. */
function row(o: { tile: string; name: string; line: string; href: string; go: string }) {
  return `<tr><td width="44" valign="top" style="padding:14px 0;border-top:1px solid ${LINE}">${o.tile}</td><td valign="middle" style="padding:14px 12px;border-top:1px solid ${LINE};font-family:${FONT}"><a href="${esc(o.href)}" style="font-size:14px;line-height:20px;font-weight:600;color:${INK};text-decoration:none">${esc(o.name)}</a>${o.line ? `<div style="font-size:13px;line-height:19px;color:${MUTED}">${esc(o.line)}</div>` : ""}</td><td align="right" valign="middle" style="padding:14px 0;border-top:1px solid ${LINE};font-family:${FONT};font-size:13px;line-height:20px;font-weight:500;white-space:nowrap"><a href="${esc(o.href)}" style="color:${TEXT};text-decoration:underline">${esc(o.go)}</a></td></tr>`;
}
const iconTile = (root: string, icon: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="44" height="44" align="center" valign="middle" bgcolor="#f4f4ef" style="background:#f4f4ef;border-radius:10px;width:44px;height:44px"><img src="${root}/email/icons/${icon}.png" width="20" height="20" alt="" style="display:block;border:0;width:20px;height:20px;margin:0 auto"></td></tr></table>`;
const photoTile = (src: string) => `<img src="${esc(src)}" width="44" height="44" alt="" style="display:block;border:0;width:44px;height:44px;object-fit:cover;border-radius:10px">`;

/** Tia's face with her words in a bubble. */
const bubble = (root: string, inner: string) =>
  table(
    `<tr><td width="48" valign="top"><img src="${root}/email/tia.png" width="40" height="40" alt="Tia" style="display:block;border:0;width:40px;height:40px"></td><td valign="top" bgcolor="#f4f4ef" style="background:#f4f4ef;border-radius:4px 14px 14px 14px;padding:12px 16px 14px;font-family:${FONT}">${inner}</td></tr>`,
  );
const said = ({ title, text, href }: { title: string; text: string; href: string }, top: boolean) =>
  `<div style="${top ? "" : "margin-top:12px"}">${title ? `<p style="margin:0 0 2px;font-size:13px;line-height:19px;font-weight:600"><a href="${esc(href)}" style="color:${INK};text-decoration:none">${esc(title)}</a></p>` : ""}<p style="margin:0;font-size:14px;line-height:21px;color:${TEXT}">${esc(text).replace(/\n+/g, "<br>")}</p></div>`;

/** Sheets of paper under the picture: there's more than this one. */
const sheets = (more: number) =>
  Array.from({ length: Math.min(more, 2) }, (_, i) => `<div style="height:7px;margin:0 ${14 * (i + 1)}px;background:#ffffff;border:1px solid #e6e6df;border-top:0;border-radius:0 0 12px 12px;font-size:0;line-height:0">&nbsp;</div>`).join("");

/** Tia's email for one campaign: what she made and what she needs. `w` is null when it couldn't be read. */
function tiaEmail(d: Digest, root: string, w: Works | null): MailParts {
  const plan = d.plan!;
  const go = linkTo(root);
  const done = d.alerts.filter((a) => a.kind === "review");
  const stuck = d.alerts.filter(isBlocked);
  const pieces = piecesOf(d, w);
  const made = countWords(pieces.map((p) => p.kind));
  const campaign = go(`/campaigns/${plan.id}`);
  const title = made ? `${made} for ${plan.name}` : done.length ? `${plan.name} is ready for review` : `${plan.name} needs your input`;
  const subject = (made ? `Ready for review: ${made.toLowerCase()} for ${plan.name}` : done.length ? `Ready for review: ${plan.name}` : `Your input needed: ${plan.name}`).slice(0, SUBJECT_MAX);
  const tasks = `${done.length} ${done.length === 1 ? "task" : "tasks"}`;
  const sub = done.length ? `Tia completed ${tasks}. Nothing has been sent.` : "Tia stopped and needs a person for the next step.";

  const lead = pieces.find((p) => p.draw);
  // Her longest say is about her first tasks; the rest open from the campaign.
  const notes = done.flatMap((a) => {
    const text = sentences(noteWords(a.task?.note ?? ""), Math.round(NOTE_MAX / Math.min(done.length, TIA_SAYS)));
    return text ? [{ title: done.length > 1 ? a.title : "", text, href: go(a.href) }] : [];
  });
  const shownNotes = notes.slice(0, TIA_SAYS);
  const needs = stuck.map((a) => ({ title: a.title, text: sentences(noteWords(a.task?.note ?? ""), NOTE_MAX) || "Open the task to see why.", href: go(a.href) }));
  const about = (p: Piece) => [p.kind, p.about, p.at ? dateWords(p.at, w?.timezone ?? "UTC") : ""].filter(Boolean).join(", ");
  const rows = pieces.slice(0, SHOWN).map((p) => ({ tile: p.image ? photoTile(p.image) : iconTile(root, ICONS[p.kind] ?? "page"), name: p.name, line: about(p), href: go(p.href), go: "Review" }));
  const more = pieces.length - rows.length;

  const taskList = done.map((a) => ({ tile: iconTile(root, "flag"), name: a.title, line: "", href: go(a.href), go: "Review" }));
  const gap = `<div style="height:24px;font-size:0;line-height:0">&nbsp;</div>`;
  const visual = lead ? `<a href="${esc(go(lead.href))}" style="text-decoration:none">${lead.draw}</a>${sheets(pieces.length - 1)}` : table(`<tr><td align="center"><img src="${root}/email/tia.png" width="88" height="88" alt="Tia" style="display:block;border:0;width:88px;height:88px"></td></tr>`);
  const body = [
    shownNotes.length ? bubble(root, shownNotes.map((x, i) => said(x, i === 0)).join("")) : "",
    rows.length ? label("Created") + table(rows.map(row).join("")) + (more > 0 ? `<p style="margin:0;font-family:${FONT};font-size:13px;line-height:20px;color:${MUTED}">${more} more in the campaign</p>` : "") : done.length > shownNotes.length ? label("Completed") + table(taskList.slice(0, SHOWN).map(row).join("")) : "",
    needs.length ? label("Needs your input") + table(needs.map((x) => row({ tile: iconTile(root, "key"), name: x.title, line: x.text, href: x.href, go: "Open" })).join("")) : "",
  ]
    .filter(Boolean)
    .join(gap);
  const button = { label: done.length ? "Review campaign" : "Open campaign", url: campaign };
  const html = layout({ preheader: shownNotes[0]?.text ?? needs[0]?.text ?? sub, kicker: done.length ? "Ready for review" : "Input needed", title, sub, visual, body, button }, FOOT);
  const text = [
    title,
    sub,
    "",
    ...shownNotes.flatMap((x) => [x.title ? `${x.title}: ${x.text}` : x.text, ""]),
    ...(rows.length ? rows : taskList).map((r) => `- ${r.name}${r.line ? ` (${r.line})` : ""}\n  ${r.href}`),
    ...(needs.length ? ["", "Needs your input", ...needs.map((x) => `- ${x.title}: ${x.text}\n  ${x.href}`)] : []),
    "",
    `${button.label}: ${button.url}`,
    "",
    "--",
    FOOT,
  ].join("\n");
  return { subject, html, text };
}

const KIND_WORDS: Record<Alert["kind"], string> = { mention: "You were mentioned on", assigned: "Assigned to you:", approve: "Waiting for your approval:", review: "Completed by Tia, ready for review:", late: "Overdue:" };
const KIND_TITLES: Record<Alert["kind"], string> = { mention: "Mention", assigned: "Assigned to you", approve: "Waiting for your approval", review: "Ready for review", late: "Overdue" };
const KIND_ICONS: Record<Alert["kind"], string> = { mention: "chat", assigned: "flag", approve: "shield", review: "target", late: "clock" };
const ALERTS_SHOWN = 20;

/** Mentions, assignments and approvals, each linked into the app. */
function updatesEmail(d: Digest, root: string): MailParts {
  const go = linkTo(root);
  const one = d.alerts.length === 1 ? d.alerts[0]! : null;
  const subject = (one ? `${KIND_WORDS[one.kind]} ${one.title}` : `${d.alerts.length} updates on your campaigns`).slice(0, SUBJECT_MAX);
  const shown = d.alerts.slice(0, ALERTS_SHOWN);
  const more = d.alerts.length - shown.length;
  const hero = (a: AlertRow) => card(table(`<tr><td width="44" valign="middle">${iconTile(root, KIND_ICONS[a.kind])}</td><td valign="middle" style="padding-left:14px;font-family:${FONT}"><div style="font-size:13px;line-height:19px;color:${MUTED}">${esc(KIND_TITLES[a.kind])}</div><div style="font-size:15px;line-height:21px;font-weight:600;color:${INK}">${esc(a.title)}</div></td></tr>`), "14px 16px");
  const rows = shown.map((a) => row({ tile: iconTile(root, KIND_ICONS[a.kind]), name: a.title, line: [KIND_TITLES[a.kind], a.plan?.name].filter(Boolean).join(", "), href: go(a.href || "/campaigns"), go: "Open" }));
  const button = one ? { label: "Open", url: go(one.href || "/campaigns") } : { label: "Open Campaigns", url: `${root}/campaigns` };
  const html = layout(
    {
      preheader: shown.map((a) => a.title).join(", "),
      kicker: one ? KIND_TITLES[one.kind] : "Campaigns",
      title: one ? one.title : `${d.alerts.length} updates on your campaigns`,
      sub: one?.plan && one.plan.name !== one.title ? one.plan.name : undefined,
      visual: one ? hero(one) : hero(shown[0]!) + sheets(d.alerts.length - 1),
      body: one ? "" : table(rows.join("")) + (more > 0 ? `<p style="margin:0;font-family:${FONT};font-size:13px;line-height:20px;color:${MUTED}">${more} more in Campaigns</p>` : ""),
      button,
    },
    FOOT,
  );
  const text = [one ? "An update on your campaigns" : `${d.alerts.length} updates on your campaigns`, "", ...shown.map((a) => `${KIND_WORDS[a.kind]} ${a.title}\n${go(a.href || "/campaigns")}`), ...(more > 0 ? [`${more} more in Campaigns`] : []), "", `Open Campaigns: ${root}/campaigns`].join("\n");
  return { subject, html, text };
}

/** The email for one digest. `works` is what alert_works read, for a campaign Tia worked on. */
export function alertEmail(d: Digest, base: string, works: Works | null = null): MailParts {
  const root = trimSlashes(base);
  return d.plan ? tiaEmail(d, root, works) : updatesEmail(d, root);
}
