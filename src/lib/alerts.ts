// Alert messages for Slack and email: one message per project, listing real failures and fixes waiting for approval.

import { iconTile, note, row, stats, systemMail, table } from "./mail/kit.ts";
import { APP_URL } from "./site.ts";
import { cut } from "./text.ts";

export type AlertFailure = {
  runId: string;
  test: string;
  environment: string;
  /** How the run started: a schedule, a pull request (ci) or an API key. */
  source: string;
  verdict: "app_bug" | "flaky" | "setup" | null;
  reason: string | null;
  failedStep: { position: number; label: string } | null;
};
export type AlertHeal = { healId: string; test: string; stepLabel: string };

const MAX_ITEMS = 10;
const SOURCE: Record<string, string> = { schedule: "schedule", ci: "pull request", api: "API" };
const KIND: Record<string, string> = { app_bug: "App bug", flaky: "Failed again on re-run" };

const runUrl = (id: string) => `${APP_URL}/runs/${id}`;
const healUrl = (id: string) => `${APP_URL}/approvals/${id}`;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function alertTitle(project: string, failures: AlertFailure[], heals: AlertHeal[]): string {
  const parts: string[] = [];
  if (failures.length) parts.push(`${plural(failures.length, "test", "tests")} failed`);
  if (heals.length) parts.push(`${plural(heals.length, "fix", "fixes")} waiting for approval`);
  return `${project}: ${parts.join(", ")}`;
}

const why = (f: AlertFailure) => [f.verdict ? KIND[f.verdict] : "Failed", f.reason].filter(Boolean).join(": ");
const where = (f: AlertFailure) => `${f.environment}${SOURCE[f.source] ? `, ${SOURCE[f.source]}` : ""}`;
const slackText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** A Slack incoming-webhook message (Block Kit). */
export function slackMessage(project: string, failures: AlertFailure[], heals: AlertHeal[]) {
  const title = alertTitle(project, failures, heals);
  const blocks: Record<string, unknown>[] = [{ type: "section", text: { type: "mrkdwn", text: `*${slackText(title)}*` } }];
  for (const f of failures.slice(0, MAX_ITEMS)) {
    const lines = [`*${slackText(f.test)}*  ·  ${slackText(where(f))}`, slackText(cut(why(f), 280))];
    if (f.failedStep) lines.push(`Step ${f.failedStep.position}: ${slackText(cut(f.failedStep.label, 200))}`);
    blocks.push({
      type: "section",
      text: { type: "mrkdwn", text: lines.join("\n") },
      accessory: { type: "button", text: { type: "plain_text", text: "Open run" }, url: runUrl(f.runId) },
    });
  }
  for (const h of heals.slice(0, MAX_ITEMS)) {
    blocks.push({
      type: "section",
      text: { type: "mrkdwn", text: `*${slackText(h.test)}*  ·  fix for "${slackText(cut(h.stepLabel, 200))}"` },
      accessory: { type: "button", style: "primary", text: { type: "plain_text", text: "Review fix" }, url: healUrl(h.healId) },
    });
  }
  const more = Math.max(0, failures.length - MAX_ITEMS) + Math.max(0, heals.length - MAX_ITEMS);
  if (more) blocks.push({ type: "context", elements: [{ type: "mrkdwn", text: `And ${more} more in <${APP_URL}/runs|Claritia>.` }] });
  return { text: title, blocks };
}


/** The same alert as an email, in the brand's plain style: square boxes, one blue link color, no images. */
/** `slackError` is why Slack didn't take the same alert, when it didn't. */
export function emailMessage(project: string, failures: AlertFailure[], heals: AlertHeal[], slackError?: string) {
  const noSlack = slackError ? `This alert didn't reach Slack. ${cut(slackError, 200)}` : "";
  const subject = alertTitle(project, failures, heals);
  const list = [
    ...failures.slice(0, MAX_ITEMS).map((f) => ({ icon: "flag", name: f.test, line: [where(f), cut(why(f), 280), f.failedStep ? `Step ${f.failedStep.position}: ${cut(f.failedStep.label, 200)}` : ""].filter(Boolean).join(". "), href: runUrl(f.runId), go: "Open run" })),
    ...heals.slice(0, MAX_ITEMS).map((h) => ({ icon: "shield", name: h.test, line: `A fix for "${cut(h.stepLabel, 200)}" is waiting for approval.`, href: healUrl(h.healId), go: "Review fix" })),
  ];
  const more = Math.max(0, failures.length - MAX_ITEMS) + Math.max(0, heals.length - MAX_ITEMS);
  return systemMail({
    subject,
    preheader: list.map((x) => x.name).join(", "),
    kicker: project,
    title: failures.length ? "Caught before your customers did" : "A fix is ready for your approval",
    sub: failures.length ? "Something on your site stopped working the way it should. Here's where, so the fix can be a quick one." : "Your site changed, and the test has a way to keep up. Have a look and approve it.",
    panel: failures.length ? "butter" : "mint",
    visual: stats([...(failures.length ? [{ n: String(failures.length), label: failures.length === 1 ? "Test failed" : "Tests failed" }] : []), ...(heals.length ? [{ n: String(heals.length), label: heals.length === 1 ? "Fix to approve" : "Fixes to approve" }] : [])]),
    body: table(list.map((x) => row({ ...x, tile: iconTile(x.icon) })).join("")) + (more ? note(`And ${more} more in Claritia.`) : "") + (noSlack ? note(noSlack) : ""),
    button: { label: "Open Claritia", url: `${APP_URL}/runs` },
    text: [...list.map((x) => `${x.name}\n${x.line}\n${x.href}\n`), ...(more ? [`And ${more} more: ${APP_URL}/runs`] : []), ...(noSlack ? [noSlack] : []), `Change alerts in Settings: ${APP_URL}/settings`],
    foot: "You're receiving this email because this address gets alerts. Change them in Settings on Claritia.",
  });
}

/** A Slack incoming webhook address. */
export const SLACK_WEBHOOK = /^https:\/\/hooks\.slack\.com\/(services|workflows|triggers)\/[A-Za-z0-9/_-]+$/;
