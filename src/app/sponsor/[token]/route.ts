import { serviceClient } from "@/lib/serviceClient";
import { sponsorReportPage, type SponsorReport } from "@/lib/newsletters/growPages";
import { notice, NO_STORE, NOT_FOUND } from "@/lib/newsletters/readerRoutes";

// A sponsor's read-only report (docs/v4-ke.md, K16): each post that carried its block, with sends, opens and clicks.
// The link is the secret; the page holds no reader data.

const TOKEN_MIN = 32;

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = serviceClient();
  const report = db && token.length >= TOKEN_MIN ? ((await db.rpc("sponsor_report", { p_token: token })).data as SponsorReport | null) : null;
  if (!report) return notice(NOT_FOUND, "Not found", "This report isn't here.");
  return new Response(sponsorReportPage(report), { headers: NO_STORE });
}
