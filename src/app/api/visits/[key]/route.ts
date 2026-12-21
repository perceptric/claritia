import { after } from "next/server";
import { edgeCountry } from "@/lib/forms/server";
import { ipOf, isPrefetch } from "@/lib/pages/visit";
import { serviceClient } from "@/lib/serviceClient";
import {
  cleanPath,
  hostOf,
  isBot,
  isSiteKey,
  Limiter,
  PER_IP_MINUTE,
  PER_KEY_MINUTE,
} from "@/lib/visitors/track";
import { countryOfIp } from "@/lib/visitors/geo";
import { recordFill, recordTime, recordView } from "@/lib/visitors/trackServer";

// /api/visits/<site key>: what the tag on the team's site sends (227, the beacon in /f/embed.js). Anyone may post from
// any site, so it sets no cookies, reads a small JSON body sent as text/plain (no preflight), drops bots, prefetches,
// Do Not Track and Global Privacy Control, and caps each key and each address per minute. Every answer is the same
// empty 204, sent before the work, so the team's page never waits.
//   { k: "view", p: path, r: referrer, us: utm_source, um: utm_medium, pd: paid click }
//   { k: "time", ms: time the page was in front }
//   { k: "fill", s: submission id }   a form filled on the page

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};
const MAX_BYTES = 2_000;
const perKey = new Limiter(PER_KEY_MINUTE);
const perIp = new Limiter(PER_IP_MINUTE);
const done = () => new Response(null, { status: 204, headers: CORS });
const text = (v: unknown, max: number) =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;

export function OPTIONS() {
  return done();
}

export async function POST(
  request: Request,
  ctx: { params: Promise<{ key: string }> },
) {
  const { key } = await ctx.params;
  if (!isSiteKey(key)) return done();
  const h = request.headers;
  const ua = h.get("user-agent") ?? "";
  if (
    isBot(ua) ||
    isPrefetch(h) ||
    h.get("dnt") === "1" ||
    h.get("sec-gpc") === "1"
  )
    return done();
  const ip = ipOf(h);
  if (!ip || !perKey.take(key) || !perIp.take(ip)) return done();

  let b: Record<string, unknown> = {};
  try {
    const raw = await request.text();
    if (raw.length > MAX_BYTES) return done();
    const parsed: unknown = JSON.parse(raw || "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
      b = parsed as Record<string, unknown>;
  } catch {
    return done();
  }
  let host: string | null = null;
  try {
    host = new URL(
      h.get("origin") || h.get("referer") || "",
    ).hostname.toLowerCase();
  } catch {}
  const db = serviceClient();
  if (!db || !host) return done();
  const seen = { key, host, ip, ua };

  after(async () => {
    try {
      if (b.k === "time") await recordTime(db, { ...seen, ms: Number(b.ms) });
      else if (b.k === "fill")
        await recordFill(db, { ...seen, submission: String(b.s ?? "") });
      else {
        const path = cleanPath(b.p);
        if (!path) return;
        await recordView(db, {
          ...seen,
          path,
          referrer: hostOf(b.r),
          utmSource: text(b.us, 100),
          utmMedium: text(b.um, 100),
          paid: b.pd === 1 || b.pd === true,
          // A CDN's own header where there is one, else DB-IP's database on this server (geo.ts).
          country: edgeCountry(request) ?? countryOfIp(ip),
          city: text(h.get("cf-ipcity"), 100),
        });
      }
    } catch (e) {
      console.error("[visits]", e instanceof Error ? e.message : e);
    }
  });
  return done();
}
