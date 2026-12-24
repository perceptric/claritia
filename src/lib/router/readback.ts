// Read it back (docs/router-ux-v2.md Part 12): a whole setup as a short paragraph, made from the setup itself, so it
// is always exact. Shown on Overview, used before and after on Publish, and copied to Slack to tell the team.

import { minutesWords } from "./explain.ts";
import { BASE_FIELDS, ruleWords, type FieldDef } from "./conditions.ts";
import { defaultSla, type RouterBody } from "./types.ts";

const METHOD = { rr: "round robin", weighted: "weighted", load: "fewest meetings first" } as const;

/** `names`: teammates by id. `fields`: for rule sentences. */
export function readBack(body: RouterBody, o: { names?: Record<string, string>; fields?: FieldDef[] } = {}): string {
  const who = (id: string) => o.names?.[id] ?? "a former team member";
  const team = (id: string) => body.queues.find((q) => q.id === id);
  const out: string[] = [];

  if (body.spam.on) {
    const checks = [body.spam.disposable && "disposable emails", body.spam.fakeName && "invalid names", body.spam.tooMany && "too many submissions from one contact", body.spam.freeMail && "personal emails"].filter(Boolean) as string[];
    out.push(checks.length ? `Leads with ${list(checks)} are held for review.` : "Leads from blocked domains are held for review.");
  }
  if (body.account.on) out.push(`A lead from an existing company is assigned to ${body.account.oppFirst ? "the owner of its open deal, or the company owner" : "the company owner"}.`);
  if (body.keep.on) {
    const away = { keep: "waits for the owner", backup: "is assigned to the backup", route: "is rerouted to a team" }[body.keep.whenOut];
    out.push(`A lead with an existing owner stays with that owner. When the owner is unavailable, it ${away}.`);
  }
  if (body.rules.on) {
    for (const r of body.rules.list) {
      if (r.on === false) continue;
      const q = team(r.queue);
      const sentence = ruleWords(r, o.fields?.length ? o.fields : BASE_FIELDS, body.territories);
      const lower = sentence.charAt(0).toLowerCase() + sentence.slice(1);
      const to = r.then === "hold" ? "it is held for review" : r.then === "owner" ? "it is assigned to the company owner" : `it is assigned to ${q ? `the ${q.name} team, ${METHOD[q.method]}` : "a deleted team"}`;
      out.push(`When ${lower}, ${to}.`);
    }
  }
  const fb = body.fallback;
  out.push(!fb ? "Unmatched leads have no recipient." : fb.kind === "user" ? `Fallback: assign to ${who(fb.id)}.` : `Fallback: the ${team(fb.id)?.name ?? "removed"} team.`);
  const sla = body.sla ?? defaultSla();
  if (sla.on) {
    const then = sla.next === "route" ? "it is reassigned" : sla.next === "manager" ? `it is assigned to ${sla.manager ? who(sla.manager) : "the manager"}` : "they receive a reminder";
    out.push(`Team members must respond within ${minutesWords(sla.minutes)}, or ${then}.`);
  }
  return out.join(" ");
}

function list(xs: string[]): string {
  if (xs.length <= 1) return xs[0] ?? "";
  return `${xs.slice(0, -1).join(", ")} or ${xs[xs.length - 1]}`;
}

export type PlanLine = { kind: "spam" | "account" | "keep" | "rule" | "fallback" | "sla"; id?: string; name?: string; text: string; off?: boolean };

/**
 * The setup as numbered lines for the plan card (docs/routing-chat-plan.md 1.2), one per step a lead goes through,
 * in the order they run. Made from the setup itself, like `readBack`, so each line is exactly what will run.
 */
export function planLines(body: RouterBody, o: { names?: Record<string, string>; fields?: FieldDef[] } = {}): PlanLine[] {
  const who = (id: string) => o.names?.[id] ?? "a former team member";
  const team = (id: string) => body.queues.find((q) => q.id === id);
  const fields = o.fields?.length ? o.fields : BASE_FIELDS;
  const teamWords = (id: string) => {
    const q = team(id);
    if (!q) return "a recipient that isn't set";
    if (q.members.length === 1) return who(q.members[0]!.user);
    return `the ${q.name} team, ${METHOD[q.method]}`;
  };
  const out: PlanLine[] = [];
  if (body.spam.on) {
    const checks = [body.spam.disposable && "disposable emails", body.spam.fakeName && "invalid names", body.spam.tooMany && "too many submissions in an hour", body.spam.freeMail && "personal emails"].filter(Boolean) as string[];
    out.push({ kind: "spam", text: checks.length ? `Leads with ${list(checks)} are held for review.` : "Leads from blocked domains are held for review." });
  }
  if (body.account.on) out.push({ kind: "account", text: `If the lead's company is already in your CRM, the lead is assigned to ${body.account.oppFirst ? "the owner of its open deal, or the company owner" : "the company owner"}.` });
  if (body.keep.on) out.push({ kind: "keep", text: `If the lead already has an owner, it stays with that owner${body.keep.whenOut === "backup" ? ". When the owner is unavailable, the backup receives it" : body.keep.whenOut === "route" ? ", unless the owner is unavailable" : ""}.` });
  if (body.rules.on)
    for (const r of body.rules.list) {
      if (r.on === false) continue;
      const when = r.conds.length ? ruleWords(r, fields, body.territories) : "";
      const then = r.then === "hold" ? "is held for review" : r.then === "owner" ? "is assigned to the company owner" : `is assigned to ${teamWords(r.queue)}`;
      out.push({ kind: "rule", id: r.id, name: r.name, text: when ? `If ${when.charAt(0).toLowerCase() + when.slice(1)}, the lead ${then}.` : `No conditions. The lead ${then}.` });
    }
  const fb = body.fallback;
  out.push({ kind: "fallback", text: !fb ? "Leads that match no rule have no recipient." : `Leads that match no rule are assigned to ${fb.kind === "user" ? who(fb.id) : teamWords(fb.id)}.` });
  const sla = body.sla ?? defaultSla();
  if (sla.on) {
    const then = sla.next === "route" ? "the lead is assigned to the next team member" : sla.next === "manager" ? `the lead is assigned to ${sla.manager ? who(sla.manager) : "the manager"}` : "they receive a reminder";
    out.push({ kind: "sla", text: `A team member has ${minutesWords(sla.minutes)} to respond. Otherwise, ${then}.` });
  }
  return out;
}
