import { countdownGif } from "../../../../lib/emails/countdownGif.ts";

// GET /api/countdown/<unix>-<rrggbb>.gif: the Countdown block's picture (docs/transactional-newsletter-v4-plan.md K1).
// Public and stateless: the address holds the end time and the brand color, so any email can load it. Mail apps
// fetch it when the email opens; a short cache keeps it close to the right time.

export const dynamic = "force-dynamic";

// The picture's name: "1798761600-1f8a5b.gif" matches; "abc.gif" and "1798761600-red.gif" don't.
// https://regex101.com/?regex=%5E(%5Cd%7B9%2C11%7D)-(%5B0-9a-f%5D%7B6%7D)(%3F%3A%5C.gif)%3F%24&testString=1798761600-1f8a5b.gif
const NAME = /^(\d{9,11})-([0-9a-f]{6})(?:\.gif)?$/i;
const CACHE_SECONDS = 30;

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const m = NAME.exec(id);
  if (!m) return new Response("Not found", { status: 404 });
  const gif = countdownGif(Number(m[1]), `#${m[2]}`, Date.now());
  return new Response(Buffer.from(gif), {
    headers: { "Content-Type": "image/gif", "Cache-Control": `public, max-age=${CACHE_SECONDS}`, "X-Content-Type-Options": "nosniff" },
  });
}
