// What a team pastes into its AI coding tool, or hands to a developer (docs/connect-your-app.md): every event with its
// exact name, when to send it and what it carries, how to send it, and the rules that keep a failed call from breaking a
// sign-up. Runs anywhere, so the screen, the MCP tools and the tests read the same words.

import { eventSnippet, type SnippetLang } from "../../api/snippets.ts";
import { sampleOf } from "../tx.ts";
import { NO_CONTACT, type Expected } from "./events.ts";
import { everyEmail, whenOf } from "./sets.ts";

const SAMPLES = new Map(everyEmail().flatMap((e) => e.details.map((d) => [`${e.event}.${d.key}`, d.sample] as const)));
export const sampleFor = (event: string, key: string): string => SAMPLES.get(`${event}.${key}`) ?? sampleOf(key);
const isLink = (key: string) => /(^|_)(link|url)$/.test(key);

/** When the app sends it, in words. */
export const momentOf = (e: Pick<Expected, "event" | "flows">): string => whenOf(e.event) ?? `The moment for “${e.flows[0]?.name ?? e.event}”`;
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** The call for one event with sample details. `agreed`: with what a person who agreed to emails adds. */
export function eventCall(e: Expected, agreed = true): Record<string, unknown> {
  return {
    event: e.event,
    email: "ana@example.com",
    ...(e.details.length ? { properties: Object.fromEntries(e.details.map((d) => [d.key, sampleFor(e.event, d.key)])) } : {}),
    ...(e.stops ? { fields: { [e.event]: "yes" } } : {}),
    ...(e.marketing && agreed ? { add_contact: true, consent: "opt_in" } : {}),
    idempotency_key: `${e.event}-1042`,
  };
}

const detailWords = (d: Expected["details"][number]) => `${d.key}${isLink(d.key) ? " (the full https:// address)" : ""}${d.required ? "" : " (optional)"}`;
const eventLines = (e: Expected, i: number) =>
  [
    `${i + 1}. ${e.event}`,
    `   When: ${lower(momentOf(e))}`,
    `   properties: ${e.details.map(detailWords).join(", ") || "none"}`,
    ...(e.stops ? [`   fields: { "${e.event}": "yes" }`, "   This ends the setup emails for that person."] : []),
    ...(e.marketing ? ['   Only for a person who agreed to emails, also send "add_contact": true and "consent": "opt_in".'] : []),
  ].join("\n");

/** The rules every way of adding the events follows. */
export const RULES = [
  "Send from the server only. The key must never reach the browser, a log or the repository.",
  "If a call fails, log it and carry on. It must never stop a sign-up or a payment. Use a timeout of 5 seconds.",
  "Send an idempotency_key for each moment, such as the payment's ID, so nobody gets an email twice.",
];

const base = (url: string) => url.replace(/\/$/, "");
const HOW = (url: string) => `POST ${base(url)}/api/v1/events
Authorization: Bearer (the CLARITIA_KEY environment variable)
Content-Type: application/json
Body: { "event", "email", "properties", "idempotency_key" }`;

/** For Claude Code, Cursor, Lovable and the rest. */
export function connectPrompt(events: Expected[], url: string): string {
  const u = base(url);
  return `Connect this app to Claritia, which sends its emails.

API guide: ${u}/docs/api#events

Send these events, with exactly these names:

${events.map(eventLines).join("\n\n")}

How to send one:
${HOW(url)}

Rules:
- First, list the file where each of these moments happens. Wait for my OK before you change anything.
${RULES.map((r) => `- ${r}`).join("\n")}
- If this app already sends one of these emails another way, tell me, so people don't get two.
- If this app has no such moment, skip that event and tell me.

When the code is in:
- Send each event once with a test account's email. While an email is a draft, nothing is sent: the answer has "draft": true, and "missing" lists any details left out.
- Then tell Claritia where each one is:
  POST ${u}/api/v1/events/added
  Body: { "events": [{ "event": "${events[0]?.event ?? "account_created"}", "file": "src/example.ts" }] }`;
}

/** Everything a developer needs, in their language. */
export function developerPack(events: Expected[], url: string, lang: SnippetLang): string {
  return [
    `Claritia sends this app's emails. Send it an event at each of these moments.\n\nAPI guide: ${base(url)}/docs/api#events\nKey: the CLARITIA_KEY environment variable\n\n${RULES.map((r) => `- ${r}`).join("\n")}`,
    ...events.map((e, i) => `${eventLines(e, i)}\n\n${eventSnippet(lang, url, eventCall(e))}`),
  ].join("\n\n\n");
}

/** For an event that arrived without something its email needs. */
export function fixPrompt(event: string, missing: string[]): string {
  const gone = missing.filter((k) => k !== NO_CONTACT);
  const parts = [
    ...(gone.length ? [`Claritia received ${event} without ${gone.map((k) => `"${k}"`).join(", ")} in properties, so its email can't be sent. Find where this app sends ${event} and add ${gone.map((k) => (isLink(k) ? `${k} (the full https:// address the person should open)` : k)).join(", ")}.`] : []),
    ...(missing.includes(NO_CONTACT) ? [`Claritia received ${event}, but the person isn't a contact, so the follow-up emails can't start. Where this app sends ${event}, add "add_contact": true and "consent": "opt_in", only when the person agreed to emails.`] : []),
  ];
  return `${parts.join("\n\n")}\n\nChange nothing else.`;
}

/** For an event sent under another name, or one renamed in Claritia. */
export const renamePrompt = (from: string, to: string): string => `This app sends Claritia an event named "${from}". The right name is "${to}". Find every place that sends "${from}" and change only the name. Change nothing else.`;
