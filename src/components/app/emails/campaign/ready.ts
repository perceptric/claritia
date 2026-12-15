// Ready to send (docs/campaign-page-plan.md): the checks a campaign draft passes before Send works, as the Overview's
// checklist shows them, and the first one that stops it. Pure.

import { sendCheck } from "@/lib/emails/sendCheck";
import type { EmailDoc } from "@/lib/design/email/doc";
import { abProblem, type AbState } from "../AbTest";
import type { Preview, Sender, Setup } from "./types";

export type Check = { key: "recipients" | "subject" | "sender" | "design" | "when"; label: string; ok: boolean; note: string };

// An address: something, @, something with a dot. Matches "ana@acme.com"; rejects "ana@acme" and "ana acme.com".
// https://regex101.com/?flavor=javascript&regex=%5E%5B%5E%5Cs%40%5D%2B%40%5B%5E%5Cs%40%5D%2B%5C.%5B%5E%5Cs%40%5D%2B%24&testString=ana%40acme.com%0Aana%40acme
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PAD = 2;
const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const n = (x: number) => x.toLocaleString("en-US");

/** The day after `now`, as "2027-01-05" in the browser's time zone. */
export const tomorrow = (now: number) => {
  const d = new Date(now + DAY_MS);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(PAD, "0")}-${String(d.getDate()).padStart(PAD, "0")}`;
};
export const DEFAULT_TIME = "09:00";

/** When a "later" send goes, or null for any other choice. */
export function sendAtOf(setup: Setup, now: number): Date | null {
  if ((setup.when ?? "now") !== "later") return null;
  return new Date(`${setup.day ?? tomorrow(now)}T${setup.time ?? DEFAULT_TIME}:00`);
}

export function readiness(o: {
  subject: string;
  doc: EmailDoc;
  sender: Sender | null;
  from: { email: string; reply: string };
  setup: Setup;
  preview: Preview | null;
  ab: AbState;
  now: number;
}): { checks: Check[]; problem: string } {
  const check = sendCheck(o.doc, o.subject);
  const at = sendAtOf(o.setup, o.now);
  const past = !!at && at.getTime() < o.now + MINUTE_MS;
  const noDomain = !!o.sender && !o.sender.domains.length;
  const badFrom = !!o.sender && !noDomain && !EMAIL.test(o.from.email);
  const badReply = !!o.from.reply && !EMAIL.test(o.from.reply);
  const p = o.preview;
  const checks: Check[] = [
    { key: "recipients", label: "Recipients", ok: !!p && p.ready > 0, note: p ? `${n(p.ready)} ${p.ready === 1 ? "person" : "people"}` : "Counting" },
    { key: "subject", label: "Subject", ok: !!o.subject.trim(), note: o.subject.trim() ? "" : "Add a subject" },
    {
      key: "sender",
      label: "Sender",
      ok: !!o.sender && !noDomain && !badFrom && !badReply,
      note: senderNote({ noDomain, badFrom, badReply }, o.from.email),
    },
    { key: "design", label: "Design", ok: !check.stops.length, note: check.stops[0] ?? check.warns[0] ?? "" },
    { key: "when", label: "When", ok: !past, note: past ? "Pick a time in the future" : "" },
  ];
  const first = checks.find((c) => !c.ok);
  const abWords = p ? abProblem(o.ab, p.ready) : "";
  if (!first) return { checks, problem: abWords };
  if (first.key !== "recipients") return { checks, problem: first.note || `Check ${first.label.toLowerCase()}` };
  return { checks, problem: p ? "Nobody gets this yet" : "Counting who gets it" };
}

/** The sender line: the first thing wrong with it, or the address. */
function senderNote(f: { noDomain: boolean; badFrom: boolean; badReply: boolean }, email: string): string {
  const words: [boolean, string][] = [
    [f.noDomain, "Add a verified domain in Settings › Sending"],
    [f.badFrom, "Check the From address"],
    [f.badReply, "Check the reply-to address"],
  ];
  return words.find(([on]) => on)?.[1] ?? email;
}
