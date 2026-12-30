export const dynamic = "force-static";

/** The guide to Claritia for AI tools lives on the website (tools/llms.py in claritia-site), so there's one copy to keep right. */
export function GET() {
  return new Response(null, { status: 308, headers: { location: "https://tryclaritia.com/llms.txt" } });
}
