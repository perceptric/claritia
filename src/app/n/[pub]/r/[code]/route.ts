import { linkBase } from "@/lib/email/render";
import { cleanCode, seeOther } from "@/lib/newsletters/readerRoutes";

// A subscriber's referral link, /n/<slug>/r/<code>: the newsletter's home with the code, which its signup box carries.

export async function GET(_request: Request, { params }: { params: Promise<{ pub: string; code: string }> }) {
  const { pub, code } = await params;
  const c = cleanCode(code);
  return seeOther(`${linkBase()}/n/${encodeURIComponent(pub)}${c ? `?ref=${c}` : ""}`);
}
