import type { TwilioAccount } from "./twilio.ts";

// "+18005550100", a short code "72345" and a Messaging Service "MG…" match; "*" (every number, in text_optouts) and "" don't.
const SENDER = /^(?:\+?[0-9]{3,15}|MG[0-9a-f]{32})$/;

/** What a team's own Twilio sends from here. */
export const sendersOf = (a: TwilioAccount | null): string[] => [a?.messagingSid, a?.from, a?.whatsappFrom].filter((s): s is string => !!s);

/** The senders a reply may stop or start: for a team's own Twilio (`own`) its own alone; null is Claritia's account. */
export const speaksFor = (named: string[], own: string[] | null): string[] => [...new Set(named)].filter((s) => SENDER.test(s) && (!own || own.includes(s)));
