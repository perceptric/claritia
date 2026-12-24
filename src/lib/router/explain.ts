// A run in plain sentences (docs/router.md Part 4). One function for every place a run is read: the Log, the Test
// panel, the contact page, Slack, email and MCP. `explain` returns parts with links for the screens; `plain` returns
// text. Old runs keep their own names in their facts and steps, so they read the same after the rules change.

import { BASE_FIELDS, condWords, type FieldDef } from "./conditions.ts";
import { SIGNAL_WORDS } from "./spam.ts";
import type { Decision, Facts, Method, StepResult, Territory, Why } from "./types.ts";

export type Part = string | { text: string; kind: "user" | "company" | "rule" | "queue"; id: string };

export type Line = {
  step: StepResult["step"];
  /** ✓ the step decided, ✗ it looked and passed the lead on, – it had nothing to do or was off. */
  mark: "ok" | "miss" | "skip";
  title: string;
  parts: Part[];
  /** More detail, shown folded: skipped rules, the other reps in the queue. */
  more?: Part[][];
};

const TITLES: Record<StepResult["step"], string> = {
  sla: "Follow-up time",
  spam: "Spam filter",
  check: "Checks",
  account: "Same company, same owner",
  keep: "Keep their owner",
  owners: "Existing owner",
  rules: "Assignment rules",
  queue: "Team",
  fallback: "Fallback",
  backup: "If no one is available",
  hand: "Manual",
};
const METHOD_WORDS: Record<Method, string> = { rr: "round robin", weighted: "weighted", load: "fewest meetings first" };

export function dateWords(ms: number, tz = "UTC", now = Date.now()): string {
  const days = (ms - now) / 86_400_000;
  const o: Intl.DateTimeFormatOptions = days < 6 ? { weekday: "long", timeZone: tz } : { month: "short", day: "numeric", timeZone: tz };
  try {
    return new Intl.DateTimeFormat("en-US", o).format(ms);
  } catch {
    return new Date(ms).toISOString().slice(0, 10);
  }
}

export function whyWords(why: Why | "none", until?: number | null, rep?: { capDay?: number | null; capWeek?: number | null; tz?: string }, now = Date.now()): string {
  switch (why) {
    case "not_member":
      return "is no longer in the workspace";
    case "paused":
      return until ? `is paused until ${dateWords(until, rep?.tz, now)}` : "is paused";
    case "out":
      return until ? `is out of office until ${dateWords(until, rep?.tz, now)}` : "is out of office";
    case "cap_day":
      return rep?.capDay ? `is at their daily cap of ${rep.capDay}` : "is at their daily cap";
    case "cap_week":
      return rep?.capWeek ? `is at their weekly cap of ${rep.capWeek}` : "is at their weekly cap";
    case "hours":
      return "is outside their working hours";
    case "out_of_scope":
      return "isn't a recipient in this policy";
    case "passed":
      return "already exceeded the response time for this lead";
    default:
      return "isn't available";
  }
}

const ACTION_WORDS = { keep: "Owner kept.", backup: "Backup:", route: "Routed on." } as const;

export function explain(d: Decision, f: Facts, o: { fields?: FieldDef[]; territories?: Territory[] } = {}): Line[] {
  const user = (id: string): Part => ({ text: f.reps[id]?.name || "Someone", kind: "user", id });
  const fields = o.fields ?? BASE_FIELDS;
  const territories = o.territories ?? [];
  return d.steps.map((s): Line => {
    const title = TITLES[s.step];
    switch (s.step) {
      case "sla":
        return { step: s.step, mark: "miss", title, parts: [user(s.user), ` didn't respond within ${minutesWords(s.minutes)}. Reassigned.`] };
      case "spam": {
        if (s.off) return { step: s.step, mark: "skip", title, parts: ["Off."] };
        if (s.allowed) return { step: s.step, mark: "ok", title, parts: ["On the allow list."] };
        if (s.ok) return { step: s.step, mark: "ok", title, parts: [`Passed ${s.checks} ${s.checks === 1 ? "check" : "checks"}.`] };
        return { step: s.step, mark: "miss", title, parts: [`Held: ${s.signals.map((x) => SIGNAL_WORDS[x].toLowerCase()).join(", ")}.`] };
      }
      case "account": {
        if (s.off) return { step: s.step, mark: "skip", title, parts: ["Off."] };
        if (s.miss === "no_email") return { step: s.step, mark: "skip", title, parts: ["No email to match."] };
        if (s.miss === "free_mail") return { step: s.step, mark: "skip", title, parts: ["Personal email, no account to match."] };
        if (s.miss === "no_company") return { step: s.step, mark: "skip", title, parts: [`No company for ${f.lead.domain ?? "this domain"}.`] };
        const co: Part = { text: s.company?.name ?? "The company", kind: "company", id: s.company?.id ?? "" };
        const dom = s.company?.domain ? ` (${s.company.domain})` : "";
        if (s.miss === "no_owner") return { step: s.step, mark: "skip", title, parts: [co, `${dom} has no owner.`] };
        if (s.miss === "unmapped") return { step: s.step, mark: "skip", title, parts: [co, `${dom} is owned in the CRM by a user not linked to a team member.`] };
        const via = s.via === "opp" ? [`'s open opportunity${s.opp ? ` "${s.opp}"` : ""} is owned by `] : [`${dom} is owned by `];
        const parts: Part[] = [co, ...via, user(s.owner!), "."];
        if (s.unavailable) {
          parts.push(" ", user(s.unavailable.user), ` ${whyWords(s.unavailable.why, s.unavailable.until, f.reps[s.unavailable.user], f.now)}.`);
          if (s.action) parts.push(` ${ACTION_WORDS[s.action]}`);
          if (s.backup) parts.push(" ", user(s.backup), ".");
          else if (s.action === "backup") parts.push(" No backup is available. Routing continued.");
        }
        return { step: s.step, mark: s.ok ? "ok" : "miss", title, parts };
      }
      case "keep": {
        if (s.off) return { step: s.step, mark: "skip", title, parts: ["Off."] };
        if (s.miss === "no_owner") return { step: s.step, mark: "skip", title, parts: [`${f.lead.name || "The lead"} had no owner.`] };
        if (s.miss === "unmapped") return { step: s.step, mark: "skip", title, parts: ["The CRM owner isn't linked to a team member."] };
        const parts: Part[] = [`${f.lead.name || "The lead"} is owned by `, user(s.owner!), "."];
        if (s.unavailable) {
          parts.push(" ", user(s.unavailable.user), ` ${whyWords(s.unavailable.why, s.unavailable.until, f.reps[s.unavailable.user], f.now)}.`);
          if (s.action) parts.push(` ${ACTION_WORDS[s.action]}`);
          if (s.backup) parts.push(" ", user(s.backup), ".");
          else if (s.action === "backup") parts.push(" No backup is available. Routing continued.");
        }
        return { step: s.step, mark: s.ok ? "ok" : "miss", title, parts };
      }
      case "rules": {
        if (s.off) return { step: s.step, mark: "skip", title, parts: ["Off."] };
        const more = s.skipped.map((k): Part[] => [
          "Skipped ",
          { text: `"${k.name}"`, kind: "rule", id: k.id },
          k.failed ? `: ${condWords(k.failed.cond, fields, territories)} (it's ${k.failed.actual === null || k.failed.actual === undefined || k.failed.actual === "" ? "empty" : String(k.failed.actual)}).` : ": it has no conditions.",
        ]);
        if (!s.rule) return { step: s.step, mark: "miss", title, parts: [s.skipped.length ? "No rule matched." : "No rules."], ...(more.length ? { more } : {}) };
        const matched: Part[] = [{ text: `"${s.rule.name}"`, kind: "rule", id: s.rule.id }, " matched."];
        if (s.rule.then === "hold") matched.push(" Held for review.");
        if (s.rule.then === "owner") {
          if (!s.owner) matched.push(" No owner to send it to. Routed on.");
          else if (s.unavailable) matched.push(" ", user(s.unavailable.user), ` ${whyWords(s.unavailable.why, s.unavailable.until, f.reps[s.unavailable.user], f.now)}. Routed on.`);
          else matched.push(" Sent to the owner, ", user(s.owner), ".");
        }
        return { step: s.step, mark: s.ok ? "ok" : "miss", title, parts: matched, ...(more.length ? { more } : {}) };
      }
      case "queue": {
        const q: Part = { text: s.queue.name, kind: "queue", id: s.queue.id };
        const unit = s.queue.method === "load" ? "meetings this week" : `of the last ${s.window}`;
        const more = s.others.map((x): Part[] => [user(x.user), x.why ? ` ${whyWords(x.why, x.until, f.reps[x.user], f.now)}.` : s.queue.method === "load" ? ` has ${x.n} meetings this week.` : ` had ${x.n}.`]);
        if (!s.picked) return { step: s.step, mark: "miss", title, parts: [q, `, ${METHOD_WORDS[s.queue.method]}. No one is available.`], ...(more.length ? { more } : {}) };
        const had = s.queue.method === "load" ? ` has ${s.pickedN ?? 0} ${unit}.` : s.window === 0 ? " receives the team's first lead." : ` had ${s.pickedN ?? 0} ${unit}.`;
        return { step: s.step, mark: "ok", title, parts: [q, `, ${METHOD_WORDS[s.queue.method]}. `, user(s.picked), had], ...(more.length ? { more } : {}) };
      }
      case "check":
        return {
          step: s.step,
          mark: "miss",
          title,
          parts: [s.reason === "multiple_companies" ? `${s.count ?? "Several"} companies could be this lead's. Held for review.` : `A form answer doesn't match its field mapping${s.field ? ` (${s.field})` : ""}. Held for review.`],
        };
      case "owners": {
        if (s.off) return { step: s.step, mark: "skip", title, parts: ["Off."] };
        const kindWords = (k: "company" | "contact") => (k === "company" ? "The company" : "The contact");
        const more = s.candidates
          .filter((c) => !c.picked)
          .map((c): Part[] =>
            !c.user
              ? [`${kindWords(c.kind)} ${c.miss === "no_company" ? "isn't known" : c.miss === "unmapped" ? "is owned by a user not linked to a team member" : "has no owner"}.`]
              : c.miss === "same_person"
                ? [`${kindWords(c.kind)}'s owner is the same person.`]
                : [user(c.user), ` ${whyWords(c.why ?? "none", c.until, f.reps[c.user], f.now)}. Skipped.`],
          );
        const picked = s.candidates.find((c) => c.picked);
        if (!picked?.user) return { step: s.step, mark: "skip", title, parts: ["No existing owner is available."], ...(more.length ? { more } : {}) };
        const kept = picked.user === f.owner?.user;
        return { step: s.step, mark: "ok", title, parts: [user(picked.user), kept ? " already owns this contact." : ` owns ${picked.kind === "company" ? "the company" : "the contact"}. New owner.`], ...(more.length ? { more } : {}) };
      }
      case "backup": {
        if (s.ok && s.picked) return { step: s.step, mark: "ok", title, parts: ["Backup: ", user(s.picked), "."] };
        if (s.why === "review") return { step: s.step, mark: "miss", title, parts: ["No one is available. Sent to review."] };
        if (s.why === "same_destination") return { step: s.step, mark: "miss", title, parts: ["The backup has no available members. Sent to review."] };
        if (s.to?.kind === "user" && s.why && s.why !== "none") return { step: s.step, mark: "miss", title, parts: ["The backup, ", user(s.to.id), ` ${whyWords(s.why, null, f.reps[s.to.id], f.now)}. Sent to review.`] };
        return { step: s.step, mark: "miss", title, parts: [`No one in ${s.to?.name ?? "the backup"} is available. Sent to review.`] };
      }
      case "hand":
        return { step: s.step, mark: "ok", title, parts: s.by_user ? ["Assigned to ", user(s.user), " by ", user(s.by_user), "."] : ["Assigned to ", user(s.user), "."] };
      case "fallback": {
        if (s.why === "none") return { step: s.step, mark: "miss", title, parts: [s.queue ? "No one in the fallback is available. Unassigned." : "No fallback set. Unassigned."] };
        if (s.picked) return { step: s.step, mark: "ok", title, parts: s.queue ? [{ text: s.queue.name, kind: "queue", id: s.queue.id }, ": ", user(s.picked), "."] : [user(s.picked), "."] };
        return { step: s.step, mark: "miss", title, parts: ["The fallback ", `${whyWords(s.why ?? "none", null, undefined, f.now)}. Unassigned.`] };
      }
    }
  });
}

/** "30 minutes", "2 hours", "1 day". */
export function minutesWords(m: number): string {
  if (m % 1440 === 0) return m === 1440 ? "1 day" : `${m / 1440} days`;
  if (m % 60 === 0) return m === 60 ? "1 hour" : `${m / 60} hours`;
  return m === 1 ? "1 minute" : `${m} minutes`;
}

export const partText = (p: Part) => (typeof p === "string" ? p : p.text);

/** A run as text, one line per step, for Slack, email, MCP and the timeline. */
export function plain(d: Decision, f: Facts, o: { fields?: FieldDef[]; territories?: Territory[] } = {}): string {
  return explain(d, f, o)
    .map((l) => [`${l.mark === "ok" ? "✓" : l.mark === "miss" ? "✗" : "–"} ${l.title}: ${l.parts.map(partText).join("")}`, ...(l.more ?? []).map((m) => `    ${m.map(partText).join("")}`)].join("\n"))
    .join("\n");
}

/** The result in a few words: "Lee Park", "Held", "Unassigned". */
export function resultWords(d: Pick<Decision, "result">, f: Pick<Facts, "reps">): string {
  if (d.result.kind === "held") return "Held";
  if (d.result.kind === "unassigned") return "Unassigned";
  return f.reps[d.result.user]?.name ?? "Someone";
}

/** The deciding step as a short phrase for the Log's Path column: "Matched Acme", "Rule: EMEA → round robin". */
export function pathWords(d: Decision): string {
  const r = d.result;
  if (r.kind === "held" && r.reason === "source_mapping_mismatch") return "Held: form answer doesn't match its field mapping";
  if (r.kind === "held" && r.reason === "multiple_companies") return "Held: several possible companies";
  if (r.kind === "held") return `Held: ${r.signals.map((s) => SIGNAL_WORDS[s].toLowerCase()).join(", ")}`;
  if (r.kind === "unassigned") return "No one was available";
  if (r.by === "account" && r.rule) return `Rule: ${d.steps.find((s): s is Extract<StepResult, { step: "rules" }> => s.step === "rules")?.rule?.name ?? "?"} → owner`;
  if (r.by === "account") {
    const a = d.steps.find((s): s is Extract<StepResult, { step: "account" }> => s.step === "account");
    return `Matched ${a?.company?.name ?? "the account"}${a?.backup ? " (backup)" : ""}`;
  }
  if (r.by === "keep") return "Kept owner";
  if (r.by === "fallback") return "Fallback";
  if (r.by === "backup") return "Backup";
  if (r.by === "rule") return `Rule: ${d.steps.find((s): s is Extract<StepResult, { step: "rules" }> => s.step === "rules")?.rule?.name ?? "?"} → person`;
  if (r.by === "hand") return d.steps.some((s) => s.step === "sla") ? "Response time missed: manager" : "Manual";
  const rule = d.steps.find((s): s is Extract<StepResult, { step: "rules" }> => s.step === "rules")?.rule;
  const q = d.steps.find((s): s is Extract<StepResult, { step: "queue" }> => s.step === "queue");
  const words = `Rule: ${rule?.name ?? "?"} → ${q ? METHOD_WORDS[q.queue.method] : "queue"}`;
  return d.steps.some((s) => s.step === "sla") ? `Passed on. ${words}` : words;
}
