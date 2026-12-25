// The email Send to developer sends from Identity's setup (docs/visitors-plan.md): what to add, where for this builder,
// and who asked. Written for the developer: the line to paste is the first thing they see.

import type { MailParts } from "../forms/notify.ts";
import { codeWindow, steps, systemMail } from "../mail/kit.ts";
import { PLATFORMS, tagFor, type Platform } from "./install.ts";

export function developerMail(o: { team: string; from: string; site: string; key: string; platform: Platform }): MailParts {
  const { label, where } = PLATFORMS[o.platform];
  const next = [
    { title: "Copy the line above", line: `It goes in the <head> of every page on ${o.site}` },
    { title: `Add it on ${label}`, line: where },
    { title: "Publish", line: "Claritia notices the first visit by itself" },
  ];
  return systemMail({
    subject: `Add Claritia's tag to ${o.site}`,
    preheader: "One line, about two minutes, and you're done.",
    kicker: `From ${o.team}`,
    title: "One line, and you're done",
    sub: `${o.from} at ${o.team} asked for this. It shows them which companies visit ${o.site}.`,
    panel: "sky",
    visual: codeWindow(tagFor(o.key), `In the <head> of ${o.site}`),
    body: steps(next),
    after: `<p style="margin:22px 0 0;font-family:Inter,Arial,sans-serif;font-size:13px;line-height:20px;color:#737373">It loads after the page, sets no cookies, and skips visitors who opt out with Global Privacy Control.</p>`,
    text: [`Add this line to the <head> of every page on ${o.site}:`, "", tagFor(o.key), "", `On ${label}: ${where}.`, "", "It loads after the page, sets no cookies, and skips visitors who opt out with Global Privacy Control."],
    foot: `You're receiving this email because ${o.from} sent it to you from Claritia.`,
  });
}
