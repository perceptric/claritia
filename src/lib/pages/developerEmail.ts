// The email Landing pages › Publishing sends to a team's developer (docs/landing-sites-plan.md section 9): the setup
// steps in plain words, with the code from siteWords.ts. For a website: the path code for Cloudflare, Vercel, Netlify
// and Next.js, then the embed code for site builders. For a custom domain: the one DNS record to add. Pure: the route
// (src/app/api/pages/developer) reads the page and sends it.

import { card, codeWindow, connection, FONT, iconTile, INK, para, recordList, systemMail } from "../mail/kit.ts";
import { dnsName, embedSnippet, htmlSource, PATH_HOSTS, pathSnippet } from "./siteWords.ts";

export const DEV_TOPICS = ["site", "domain"] as const;
/** What the developer sets up: the team's website, or the workspace's custom domain. */
export type DevTopic = (typeof DEV_TOPICS)[number];
/** Platforms the team can pick in Website integration. Anything else reads as "" (another platform). */
export const DEV_PLATFORMS = ["wordpress", "shopify", "webflow", "framer", "wix", "squarespace"] as const;
export type DevPlatform = (typeof DEV_PLATFORMS)[number] | "";
export const PLATFORM_NAME: Record<(typeof DEV_PLATFORMS)[number], string> = { wordpress: "WordPress", shopify: "Shopify", webflow: "Webflow", framer: "Framer", wix: "Wix", squarespace: "Squarespace" };

/** The page ending used when the workspace has no page yet. */
export const PLACEHOLDER_SLUG = "your-page";
/** The site address the path code shows; the developer changes it to theirs. */
const SAMPLE_SITE = "yoursite.com";

export type DevEmailInput = {
  topic: DevTopic;
  /** The workspace's name, like Acme. */
  team: string;
  /** Who asked, by email. */
  from: string;
  /** The app's origin, like https://app.tryclaritia.com. */
  origin: string;
  /** A page's ending, for the code. */
  slug: string;
  platform?: DevPlatform;
  /** For a custom domain: the hostname (go.acme.com) and the CNAME's value. */
  domain?: { hostname: string; target: string };
};
export type DevEmail = { subject: string; text: string; html: string };

/** One part of the email: a heading, lines, and code blocks. */
type Part = { heading?: string; lines: string[]; code?: { label: string; body: string }[] };

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
// The characters HTML treats as markup: "<" and "&" in "a < b & c" match; "abc" has none.
// https://regex101.com/?flavor=javascript&regex=%5B%26%3C%3E%22'%5D&testString=a%20%3C%20b%20%26%20c
const MARKUP = /[&<>"']/g;
export const escapeHtml = (s: string) => s.replace(MARKUP, (c) => ESCAPES[c] ?? c);

function siteParts(i: DevEmailInput): Part[] {
  const source = htmlSource(i.origin, i.slug);
  const address = `${SAMPLE_SITE}/${i.slug}`;
  const platform = i.platform ? PLATFORM_NAME[i.platform] : "";
  const intro: Part = {
    lines: [
      `${i.from} at ${i.team} uses Claritia for landing pages and asked you to add them to the company website.${platform ? ` The site runs on ${platform}.` : ""}`,
      "Setup takes about 5 minutes. Select the option that fits the site.",
    ],
  };
  const path: Part = {
    heading: "Option 1: a page address on your site (Cloudflare, Vercel, Netlify or Next.js)",
    lines: [`The page is served from your own domain, such as ${address}. Change "/${i.slug}" in the code to your preferred path, then deploy.`],
    code: PATH_HOSTS.map((h) => ({ label: h.label, body: pathSnippet(h.value, address, source) })),
  };
  const embed: Part = {
    heading: "Option 2: embed code (Webflow, Framer, Wix, Squarespace or any site)",
    lines: ["Paste this code where the page should appear. It resizes automatically."],
    code: [{ label: "Embed code", body: embedSnippet(i.origin, i.slug) }],
  };
  const end: Part = { lines: [`The page as it is now: ${i.origin}/l/${i.slug}`, `Write to ${i.from} with any questions.`] };
  return [intro, path, embed, end];
}

function domainParts(i: DevEmailInput & { domain: { hostname: string; target: string } }): Part[] {
  const { hostname, target } = i.domain;
  return [
    { lines: [`${i.from} at ${i.team} uses Claritia for landing pages and asked you to connect ${hostname}.`, "One DNS record is required. Add it where the domain's DNS is managed."] },
    { heading: "The DNS record", lines: [`Type: CNAME`, `Name: ${dnsName(hostname)}`, `Value: ${target}`] },
    { lines: [`Claritia checks for the record and then turns on the secure connection. Pages then open at https://${hostname}/<page>.`, `Write to ${i.from} with any questions.`] },
  ];
}

const textOf = (parts: Part[]) =>
  parts
    .map((p) => [p.heading ?? "", ...p.lines, ...(p.code ?? []).map((c) => `${c.label}:\n${c.body}`)].filter(Boolean).join("\n\n"))
    .join("\n\n");

const gap = `<div style="height:22px;font-size:0;line-height:0">&nbsp;</div>`;
const heading = (t: string) => `<p style="margin:0 0 4px;font-family:${FONT};font-size:16px;line-height:23px;font-weight:600;color:${INK}">${escapeHtml(t)}</p>`;

/** The developer's email, as text and HTML. Every value from the team is escaped in the HTML. */
export function developerEmail(i: DevEmailInput): DevEmail {
  const domain = i.topic === "domain" ? i.domain : undefined;
  const parts = domain ? domainParts({ ...i, domain }) : siteParts(i);
  const [intro, ...rest] = parts;
  const record = domain ? { type: "CNAME", name: dnsName(domain.hostname), value: domain.target } : null;
  // The record is the picture, so it isn't written out again under it.
  const body = rest.filter((p) => !(domain && p.heading)).map((p) => (p.heading ? heading(p.heading) : "") + p.lines.map(para).join("") + (p.code ?? []).map((c) => `<div style="height:12px;font-size:0;line-height:0">&nbsp;</div>${codeWindow(c.body, c.label)}`).join(""));
  const mail = systemMail({
    subject: domain ? `${i.team}: connect ${domain.hostname} to Claritia` : `${i.team}: add Claritia landing pages to the website`,
    preheader: domain ? "One DNS record, about two minutes." : "Two ways to add them. Pick the one that fits the site.",
    kicker: `From ${i.team}`,
    title: domain ? "One record, and it's live" : "Their new page, on your site",
    sub: intro!.lines.join(" "),
    panel: "sky",
    visual: record ? card(recordList([record], false), "4px 18px 6px") : connection({ name: i.team, line: "A landing page on Claritia", tile: iconTile("page") }, { name: "The company website", line: "The same page, at your own address", tile: iconTile("globe") }, { text: "About 5 minutes", tone: "green" }),
    body: body.join(gap),
    foot: `You're receiving this email because ${i.from} sent it to you from Claritia.`,
  });
  return { ...mail, text: textOf(parts) };
}

// An email address: "dev@acme.com" matches; "dev@acme", "dev acme.com" and "@acme.com" don't.
// https://regex101.com/?flavor=javascript&regex=%5E%5B%5E%5Cs%40%5D%2B%40%5B%5E%5Cs%40%5D%2B%5C.%5B%5E%5Cs%40%5D%2B%24&testString=dev%40acme.com
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Longest email address there is. */
export const EMAIL_MAX = 320;
/** A typed email, trimmed and lower-cased, or "" when it isn't one. */
export function devAddress(raw: unknown): string {
  const s = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return s.length <= EMAIL_MAX && EMAIL.test(s) ? s : "";
}

export const readTopic = (v: unknown): DevTopic => (v === "domain" ? "domain" : "site");
export const readPlatform = (v: unknown): DevPlatform => DEV_PLATFORMS.find((p) => p === v) ?? "";
