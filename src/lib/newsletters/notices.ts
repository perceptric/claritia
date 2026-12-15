// The emails stage K-E sends (204's newsletter_notice jobs): a referral reward, the team's note for a reward sent by
// hand, a gift to claim, a download link and a trial that ends in 3 days. Each is one short email with one button,
// in the confirm email's look (confirm.ts). Pure: the worker fills in the newsletter and sends it.

import { confirmEmail } from "./confirm.ts";
import { claimPath, downloadPath, referPath } from "./growth.ts";
import { homePath } from "./paths.ts";

export type NoticeInfo = { name: string; slug: string; logo_url: string | null; archive_on: boolean; first_name: string | null; email: string | null };
export type Notice =
  | { kind: "reward"; reward: string; reward_kind: string; step: number; months?: number; later?: boolean; code?: string; token?: string; product?: string }
  | { kind: "reward_team"; to: string; reward: string; reader: string }
  | { kind: "gift_claim"; token: string; months: number; from: string; note?: string }
  | { kind: "download"; token: string; product: string }
  | { kind: "trial_ending"; trial_end?: string | null };
export type Mail = { subject: string; html: string; text: string };

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const dateWords = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" }) : "soon";

function reward(n: Extract<Notice, { kind: "reward" }>, i: NoticeInfo, base: string): Mail {
  const hi = i.first_name ? `Hi ${i.first_name},` : "Hi,";
  const words: Record<string, { text: string; url: string; button: string }> = {
    months: {
      text: n.later ? `Your ${plural(n.months ?? 1, "free month")} will be added to your plan soon.` : `We added ${plural(n.months ?? 1, "free month")} of paid to your subscription.`,
      url: `${base}${homePath(i.slug)}`,
      button: "Read now",
    },
    coupon: { text: `Your code is ${n.code ?? ""}. Use it when you upgrade.`, url: `${base}/n/${i.slug}/upgrade?code=${encodeURIComponent(n.code ?? "")}`, button: "Use my code" },
    download: { text: `Your download is ready: ${n.product ?? "your file"}. The link works 5 times in the next 7 days.`, url: `${base}${downloadPath(i.slug, n.token ?? "")}`, button: "Download" },
    manual: { text: "We'll send it to you soon.", url: `${base}${referPath(i.slug)}`, button: "See your referrals" },
  };
  const w = words[n.reward_kind] ?? words.manual!;
  return confirmEmail(i.name, w.url, { subject: `You earned a reward from ${i.name}`, text: `${hi}\n\nThanks for sharing ${i.name}. You earned: ${n.reward}.\n\n${w.text}`, logo_url: i.logo_url, button: w.button });
}

type Of<K extends Notice["kind"]> = Extract<Notice, { kind: K }>;
const BUILD: { [K in Notice["kind"]]: (n: Of<K>, i: NoticeInfo, base: string) => Mail } = {
  reward,
  reward_team: (n, i, base) =>
    confirmEmail(i.name, `${base}/emails`, {
      subject: `Send a referral reward: ${n.reward}`,
      text: `${n.reader} earned "${n.reward}" for sharing ${i.name}.\n\nSend it to ${n.reader}, then tick it in Grow › Referrals.`,
      logo_url: i.logo_url,
      button: "Open Claritia",
    }),
  gift_claim: (n, i, base) =>
    confirmEmail(i.name, `${base}${claimPath(i.slug, n.token)}`, {
      subject: `${n.from} gave you ${i.name}`,
      text: `${n.from} gave you ${plural(n.months, "month")} of ${i.name}, paid.${n.note ? `\n\n"${n.note}"` : ""}\n\nClaim it to start reading.`,
      logo_url: i.logo_url,
      button: "Claim my gift",
    }),
  download: (n, i, base) =>
    confirmEmail(i.name, `${base}${downloadPath(i.slug, n.token)}`, {
      subject: `Your download: ${n.product}`,
      text: `Thanks for buying ${n.product}.\n\nThe link works 5 times in the next 7 days.`,
      logo_url: i.logo_url,
      button: "Download",
    }),
  trial_ending: (n, i, base) =>
    confirmEmail(i.name, `${base}/n/${i.slug}/upgrade`, {
      subject: `Your free trial of ${i.name} ends ${dateWords(n.trial_end)}`,
      text: `Your free trial ends ${dateWords(n.trial_end)}. After that, your plan starts and you're charged. You can change or cancel it any time before then.`,
      logo_url: i.logo_url,
      button: "Manage my plan",
    }),
};

/** The email for one notice. */
export const noticeEmail = (n: Notice, i: NoticeInfo, base: string): Mail => (BUILD[n.kind] as (n: Notice, i: NoticeInfo, base: string) => Mail)(n, i, base);

/** Read a job's payload as a notice, or null when it isn't one. */
export function readNotice(p: Record<string, unknown>): Notice | null {
  const kinds = new Set(["reward", "reward_team", "gift_claim", "download", "trial_ending"]);
  return typeof p.kind === "string" && kinds.has(p.kind) ? (p as unknown as Notice) : null;
}
