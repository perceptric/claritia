// The newsletter preference page went with Newsletters. Its links in emails already sent carry the same signed token as
// the unsubscribe page, so they open that page.
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return Response.redirect(new URL(`/u/${encodeURIComponent(token)}`, request.url), 308);
}
