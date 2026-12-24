// What Publish changes changes, in words (docs/forms-guided.md): the draft beside the form that's live. The list under
// the button reads these, so nobody has to remember what they touched before it goes out.

import { sameJson } from "../sameJson.ts";
import { allFields, type Field, type Form } from "./schema.ts";

/** One line of the list: its icon (forms/ic.tsx) and the words. */
export type Change = { icon: string; text: string };

/** How many names a line lists before it counts the rest. */
const NAMES_SHOWN = 3;
/** The settings a draft and the live form can differ on, with what each is called on the screen. */
const SETTINGS: [keyof Form, string, string][] = [
  ["access", "clock", "When the form opens and closes"],
  ["spam", "shield", "How junk is kept out"],
  ["consent", "box", "Permission to email"],
  ["track", "chart", "Ad and analytics codes"],
  ["keep", "data", "How long answers are kept"],
  ["submit", "text", "The words on the send button"],
  ["share", "link", "How the form's link looks when it's shared"],
];

const asked = (form: Form): Field[] => allFields(form).filter((f) => f.type !== "heading" && f.type !== "paragraph" && f.type !== "hidden");
/** What a visitor sees of a question; a setting kept beside it (its CRM field, filling from the link) is no edit. */
const shown = (f: Field) => ({ label: f.label, type: f.type, required: !!f.required, help: f.help ?? "", placeholder: f.placeholder ?? "", options: (f.options ?? []).map((o) => o.label) });
const nameOf = (f: Field) => f.label || f.key;
/** "Date, Guests and 2 more". */
function names(fields: Field[]): string {
  const first = fields.slice(0, NAMES_SHOWN).map(nameOf);
  const rest = fields.length - first.length;
  if (rest > 0) return `${first.join(", ")} and ${rest} more`;
  return first.length > 1 ? `${first.slice(0, -1).join(", ")} and ${first.at(-1)!}` : (first[0] ?? "");
}
const questions = (n: number) => `${n} ${n === 1 ? "question" : "questions"}`;

const inSlack = (f: Form) => !!f.notify?.on && !!f.notify.slack;

/** What's different between the draft and the live form; what goes out for a form that was never live. */
export function changesOf(live: Form | null, draft: Form): Change[] {
  const now = asked(draft);
  if (!live) return [{ icon: "form", text: `Your form, with ${questions(now.length)}` }];
  const was = asked(live);
  const wasBy = new Map(was.map((f) => [f.id, f]));
  const nowIds = new Set(now.map((f) => f.id));
  const added = now.filter((f) => !wasBy.has(f.id));
  const gone = was.filter((f) => !nowIds.has(f.id));
  const edited = now.filter((f) => wasBy.has(f.id) && !sameJson(shown(f), shown(wasBy.get(f.id)!)));
  const kept = (list: Field[], ids: Set<string>) => list.filter((f) => ids.has(f.id)).map((f) => f.id);
  const moved = !added.length && !gone.length && !sameJson(kept(now, nowIds), kept(was, nowIds));
  const out: Change[] = [];
  if (added.length) out.push({ icon: "plus", text: `Added ${names(added)}` });
  if (edited.length) out.push({ icon: "build", text: `Edited ${names(edited)}` });
  if (gone.length) out.push({ icon: "trash", text: `Removed ${names(gone)}` });
  if (moved) out.push({ icon: "grip", text: "Questions in a new order" });
  if (live.page && draft.page) {
    if (live.page.css !== draft.page.css || live.page.brand !== draft.page.brand) out.push({ icon: "palette", text: "The look" });
    if (!sameJson(live.page.after?.kind ?? "thanks", draft.page.after?.kind ?? "thanks") || (live.page.after?.url ?? "") !== (draft.page.after?.url ?? "")) out.push({ icon: "check", text: "What people see after they send" });
    if (!sameJson(Object.keys(live.page.langs ?? {}), Object.keys(draft.page.langs ?? {}))) out.push({ icon: "globe", text: "Languages" });
  }
  // The emails are the form's own workflow's, so only the Slack post is the form's to name.
  if (inSlack(live) !== inSlack(draft)) out.push({ icon: "bell", text: inSlack(draft) ? "Answers post in Slack" : "Answers stop posting in Slack" });
  for (const [key, icon, text] of SETTINGS) if (!sameJson(live[key] ?? null, draft[key] ?? null)) out.push({ icon, text });
  // The page's own words or rules changed, with every question the same.
  if (!out.length && live.page && draft.page && live.page.html !== draft.page.html) out.push({ icon: "form", text: "The words or rules on your pages" });
  return out;
}
