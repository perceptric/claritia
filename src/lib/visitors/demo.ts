// The Visitors demo (docs/visitors-plan.md): sample visits made in the browser, so the screen can be tried before the
// tracking in the plan is built. Nothing is saved or sent. Pure and seeded, so a run looks the same every time and
// the tests can check it.

export type DemoVisit = {
  id: string;
  /** When the visit started, ms since the epoch. */
  at: number;
  company: { name: string; domain: string } | null;
  country: string;
  city: string;
  source: "Search" | "AI" | "LinkedIn" | "Direct" | "Email" | "Ads";
  referrer: string;
  pages: { path: string; at: number }[];
  /** Seconds the tab was in front. */
  active: number;
  /** Set once the visitor fills in one of the team's forms. */
  contact: {
    name: string;
    title: string;
    email: string;
    form: string;
    at: number;
  } | null;
};

type Company = {
  name: string;
  domain: string;
  country: string;
  city: string;
  people: { name: string; title: string }[];
};

export const DEMO_COMPANIES: Company[] = [
  {
    name: "Northwind",
    domain: "northwind.io",
    country: "US",
    city: "Austin",
    people: [
      { name: "Jane Cooper", title: "VP Marketing" },
      { name: "Leo Park", title: "Growth Lead" },
    ],
  },
  {
    name: "Brightline",
    domain: "brightline.co",
    country: "GB",
    city: "London",
    people: [{ name: "Priya Shah", title: "Head of Demand Gen" }],
  },
  {
    name: "Halcyon Labs",
    domain: "halcyonlabs.com",
    country: "US",
    city: "Denver",
    people: [{ name: "Marcus Webb", title: "Founder" }],
  },
  {
    name: "Fernway",
    domain: "fernway.de",
    country: "DE",
    city: "Berlin",
    people: [{ name: "Anna Keller", title: "Marketing Manager" }],
  },
  {
    name: "Lumen Health",
    domain: "lumenhealth.com",
    country: "US",
    city: "Boston",
    people: [{ name: "Sofia Ruiz", title: "Director of Ops" }],
  },
  {
    name: "Cobalt Freight",
    domain: "cobaltfreight.com",
    country: "CA",
    city: "Toronto",
    people: [{ name: "Daniel Okafor", title: "COO" }],
  },
  {
    name: "Atlas Studio",
    domain: "atlasstudio.fr",
    country: "FR",
    city: "Paris",
    people: [{ name: "Camille Durand", title: "Brand Lead" }],
  },
];

/** Visitors with no company: a home network, a phone or a café. */
const NOWHERE = [
  { country: "US", city: "Chicago" },
  { country: "IN", city: "Bengaluru" },
  { country: "AU", city: "Sydney" },
  { country: "ES", city: "Madrid" },
];

const PATHS = [
  ["/", "/pricing", "/demo"],
  ["/blog/ai-search", "/features"],
  ["/pricing", "/security", "/customers"],
  ["/", "/integrations"],
  ["/customers/northwind", "/pricing"],
  ["/docs/getting-started"],
  ["/compare/hubspot", "/pricing", "/demo"],
];
const SOURCES: { source: DemoVisit["source"]; referrer: string }[] = [
  { source: "Search", referrer: "google.com" },
  { source: "AI", referrer: "chatgpt.com" },
  { source: "LinkedIn", referrer: "linkedin.com" },
  { source: "Direct", referrer: "" },
  { source: "AI", referrer: "perplexity.ai" },
  { source: "Email", referrer: "Newsletter" },
  { source: "Ads", referrer: "Google Ads" },
];
const FORMS = ["Demo request", "Pricing questions", "Newsletter"];

/** A small seeded random number generator (mulberry32), so every demo run is the same. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T>(r: () => number, list: T[]): T =>
  list[Math.floor(r() * list.length)]!;
const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z]+/g, ".")
    .replace(/^\.|\.$/g, "");

/** Visit number `n`, started at `at`. About one in four has no company; a few already filled a form. */
export function demoVisit(n: number, at: number): DemoVisit {
  const r = seeded(n * 7919 + 17);
  const known = r() > 0.25;
  const company = known ? pick(r, DEMO_COMPANIES) : null;
  const place = company ?? pick(r, NOWHERE);
  const from = pick(r, SOURCES);
  const paths = pick(r, PATHS);
  const step = 25_000 + Math.floor(r() * 50_000);
  const pages = paths.map((path, i) => ({ path, at: at + i * step }));
  const active = Math.round((paths.length * step) / 1000 + r() * 40);
  const visit: DemoVisit = {
    id: `demo-${n}`,
    at,
    company: company ? { name: company.name, domain: company.domain } : null,
    country: place.country,
    city: place.city,
    source: from.source,
    referrer: from.referrer,
    pages,
    active,
    contact: null,
  };
  if (company && r() < 0.3) return withForm(visit, n);
  return visit;
}

/**
 * The visitor fills in a form: the visit gets their name, as the plan's same-tab match would give it. A visit with no
 * company stays anonymous, the way the plan never guesses a name it wasn't given.
 */
export function withForm(
  v: DemoVisit,
  n: number,
  at = v.pages.at(-1)!.at + 20_000,
): DemoVisit {
  if (!v.company || v.contact) return v;
  const company = DEMO_COMPANIES.find((c) => c.domain === v.company!.domain)!;
  const r = seeded(n * 104729 + 3);
  const person = pick(r, company.people);
  const email = `${slug(person.name.split(" ")[0]!)}@${company.domain}`;
  return { ...v, contact: { ...person, email, form: pick(r, FORMS), at } };
}

/** The first screenful: `count` visits spread over the last two hours, newest first. */
export function demoStart(now: number, count = 9): DemoVisit[] {
  return Array.from({ length: count }, (_, i) =>
    demoVisit(i + 1, now - (i + 1) * 11 * 60_000),
  );
}

/**
 * One tick of the live stream. Usually a new visit arrives at the top; every fourth tick, the newest visitor that has
 * a company and no name fills in a form instead.
 */
export function demoTick(
  visits: DemoVisit[],
  tick: number,
  now: number,
): DemoVisit[] {
  if (tick % 4 === 3) {
    const i = visits.findIndex((v) => v.company && !v.contact);
    if (i >= 0) {
      const next = [...visits];
      next[i] = withForm(visits[i]!, 1000 + tick, now);
      return next;
    }
  }
  return [demoVisit(100 + tick, now), ...visits].slice(0, 60);
}
