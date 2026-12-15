import { fetchText } from "@/lib/brand/fetchSite";
import { socialCard } from "@/lib/newsletters/socialCard";
import { requireUser } from "@/lib/serverAuth";
import { bad } from "@/lib/http";

// The Social post block's fill (docs/transactional-newsletter-v4-plan.md K1): POST { url } answers the card's
// { network, author, text, image } from the post page's share tags. Any signed-in member; only X, LinkedIn, Threads
// and Instagram addresses are fetched, through the fetch that refuses private hosts.

const MAX_BYTES = 1_000_000;
const TIMEOUT_MS = 8000;

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await request.json().catch(() => ({}))) as { url?: unknown };
  const url = typeof b.url === "string" ? b.url.trim() : "";
  if (!url.startsWith("https://")) return bad("Paste the post's full address.");
  const empty = socialCard(url, "");
  if (!empty) return bad("Use a post from X, LinkedIn, Threads or Instagram.");
  const page = await fetchText(url, "text/html", MAX_BYTES, TIMEOUT_MS);
  return Response.json({ card: page ? (socialCard(url, page.text) ?? empty) : empty });
}
