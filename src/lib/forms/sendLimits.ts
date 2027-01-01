import { trustedIp } from "../authLimits.ts";
import { bucketOf, take, type Limit } from "../rateTake.ts";

// Codes and "Save and finish later" links go to whatever email or phone a visitor types, so each is counted in the
// database by who it's for, who asks and which form: nobody can use a form to flood a person, or run up the text bill.

const HOUR = 3600;
const DAY = 86_400;
/** Text messages every form on the server may send in a day. SMS_CODES_A_DAY changes it. */
const TEXTS_A_DAY = 1000;
const textsADay = () => {
  const n = Number(process.env.SMS_CODES_A_DAY);
  return Number.isInteger(n) && n > 0 ? n : TEXTS_A_DAY;
};

/** The one count every form shares. */
const TEXTS = "code:texts";

export type Ask = { form: string; to: string; headers: Headers };

const byIp = (kind: string, h: Headers, l: Limit): [string, Limit][] => {
  const ip = trustedIp(h);
  return ip ? [[bucketOf(`${kind}:ip`, ip), l]] : [];
};

/** The limits a code goes through before it's sent. */
export const codeLimits = (a: Ask & { phone: boolean }): [string, Limit][] => [
  ...byIp("code", a.headers, { windowS: HOUR, max: a.phone ? 30 : 60 }),
  [bucketOf("code:to", a.to), { windowS: HOUR, max: 5 }],
  [bucketOf("code:to:day", a.to), { windowS: DAY, max: 10 }],
  [`code:form:${a.form}`, { windowS: HOUR, max: a.phone ? 300 : 1000 }],
  ...(a.phone ? ([[TEXTS, { windowS: DAY, max: textsADay() }]] as [string, Limit][]) : []),
];

/** Tries at typing one address's code: over the three 10-minute codes that work at once, a guess stays hopeless. */
export const tryLimits = (a: Ask): [string, Limit][] => [[bucketOf(`code:try:${a.form}`, a.to), { windowS: HOUR, max: 20 }]];

/** The limits a "Save and finish later" link goes through before it's emailed. */
export const resumeLimits = (a: Ask): [string, Limit][] => [
  ...byIp("resume", a.headers, { windowS: HOUR, max: 30 }),
  [bucketOf("resume:to", a.to), { windowS: HOUR, max: 5 }],
  [bucketOf("resume:to:day", a.to), { windowS: DAY, max: 15 }],
];

/** Counts one in each, stopping at the first that's over: the seconds to wait, or 0 when the ask goes through. */
export async function overLimit(list: [string, Limit][]): Promise<number> {
  for (const [b, l] of list) {
    const wait = await take(b, l);
    if (!wait) continue;
    if (b === TEXTS) console.error(`code texts: the server's ${l.max} for today are used up (SMS_CODES_A_DAY)`);
    return wait;
  }
  return 0;
}
