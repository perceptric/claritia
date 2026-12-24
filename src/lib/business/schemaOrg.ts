// What a site already says about itself in schema.org data (docs/tia-business-map-plan.md Part 2): products, services, who
// they're for, ratings and awards, read by code with no AI. The names are checked against schema.org's own types through
// schema-dts (Apache 2.0), which is types only and adds nothing to the app.

import type { AggregateRating, Audience, Brand, Offer, Organization, Product, Service, Thing } from "schema-dts";
import { NAME_MAX, SUMMARY_MAX, type Found, type FoundItem, type FoundLink } from "./types.ts";

/** One page's `application/ld+json` blocks, as text. */
export type PageData = { url: string; json: string[] };

type NameOf<T> = Extract<T, { "@type": string }>["@type"];
const OFFERED = ["Product", "ProductGroup", "Service", "ProfessionalService", "SoftwareApplication", "WebApplication", "MobileApplication", "Course"] as const satisfies readonly NameOf<Thing>[];
const OFFERS: readonly string[] = OFFERED;
/** The properties that hold offers and audiences. Typed, so a wrong name fails the build. */
type KeyOf<T> = T extends object ? Extract<keyof T, string> : never;
const P = {
  audience: "audience" satisfies KeyOf<Extract<Product | Service, object>>,
  itemOffered: "itemOffered" satisfies KeyOf<Extract<Offer, object>>,
  rating: "aggregateRating" satisfies KeyOf<Extract<Product | Organization | Brand, object>>,
  award: "award" satisfies KeyOf<Extract<Organization | Brand, object>>,
  audienceType: "audienceType" satisfies KeyOf<Extract<Audience, object>>,
  ratingValue: "ratingValue" satisfies KeyOf<Extract<AggregateRating, object>>,
  reviewCount: "reviewCount" satisfies KeyOf<Extract<AggregateRating, object>>,
  ratingCount: "ratingCount" satisfies KeyOf<Extract<AggregateRating, object>>,
};

/** A shop can list hundreds of products: the first few say what it sells. */
const OFFERS_KEPT = 12;
const PROOF_KEPT = 6;
const DEPTH = 8;
const NODES = 2000;

type Node = Record<string, unknown>;
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const isNode = (v: unknown): v is Node => !!v && typeof v === "object" && !Array.isArray(v);
const words = (v: unknown, max: number) =>
  typeof v === "string" || typeof v === "number"
    ? String(v)
        .replace(/<[^>]*>/g, " ")
        .replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&(#39|#x27|rsquo|apos);/g, "'")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, max)
        .trim()
    : "";
const typesOf = (n: Node) => list(n["@type"]).filter((t): t is string => typeof t === "string").map((t) => t.replace(/^https?:\/\/schema\.org\//, ""));
const first = (n: Node, keys: string[]) => keys.map((k) => words(n[k], NAME_MAX)).find(Boolean) ?? "";

/** Every object in a page's data, wherever it's nested. */
function nodesIn(json: string[]): Node[] {
  const out: Node[] = [];
  const walk = (v: unknown, depth: number) => {
    if (depth > DEPTH || out.length >= NODES) return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, depth + 1));
    if (!isNode(v)) return;
    out.push(v);
    Object.values(v).forEach((x) => walk(x, depth + 1));
  };
  for (const text of json) {
    try {
      walk(JSON.parse(text), 0);
    } catch {
      // A block that isn't valid JSON is skipped: plenty of sites have one.
    }
  }
  return out;
}

/** The offers, audiences and proof a site's own data names, each with the page it's on. */
export function foundInData(pages: PageData[]): Found {
  const items = new Map<string, FoundItem>();
  const links = new Map<string, FoundLink>();
  const room = { offer: OFFERS_KEPT, audience: OFFERS_KEPT, proof: PROOF_KEPT } as Record<string, number>;
  const add = (i: FoundItem) => {
    const key = `${i.kind}:${i.name.toLowerCase()}`;
    if (items.has(key)) return true;
    if (!i.name || !room[i.kind]) return false;
    room[i.kind]!--;
    items.set(key, i);
    return true;
  };
  const link = (l: FoundLink) => links.set(`${l.kind}:${l.from}:${l.to}`.toLowerCase(), l);
  for (const { url, json } of pages) {
    const nodes = nodesIn(json);
    // An offer's own item often has no type: `{"@type": "Offer", "itemOffered": {"name": "Wedding cakes"}}`.
    const offered = new Set(nodes.flatMap((n) => list(n[P.itemOffered]).filter(isNode)));
    for (const n of nodes) {
      const isOffer = offered.has(n) || typesOf(n).some((t) => OFFERS.includes(t));
      const name = isOffer ? words(n.name, NAME_MAX) : "";
      const kept = !!name && add({ kind: "offer", name, summary: words(n.description, SUMMARY_MAX), url, quote: name });
      if (kept)
        for (const a of list(n[P.audience])) {
          const who = isNode(a) ? first(a, [P.audienceType, "name"]) : words(a, NAME_MAX);
          if (who && add({ kind: "audience", name: who, summary: "", url, quote: who })) link({ kind: "is_for", from: name, to: who });
        }
      for (const r of list(n[P.rating]).filter(isNode)) {
        const value = words(r[P.ratingValue], NAME_MAX);
        const count = words(r[P.reviewCount], NAME_MAX) || words(r[P.ratingCount], NAME_MAX);
        if (!Number(value) || !Number(count)) continue;
        const proof = `Rated ${value} from ${count} ${Number(count) === 1 ? "review" : "reviews"}`;
        if (add({ kind: "proof", name: proof, summary: "", url, quote: `${value} (${count})` }) && kept) link({ kind: "backs_up", from: proof, to: name });
      }
      for (const a of list(n[P.award])) {
        const award = words(a, NAME_MAX);
        if (award) add({ kind: "proof", name: award, summary: "", url, quote: award });
      }
    }
  }
  return { items: [...items.values()], links: [...links.values()] };
}
