import { serviceClient } from "@/lib/serviceClient";
import { linkBase } from "@/lib/email/render";
import { clearReaderCookie, safeNext } from "@/lib/newsletters/reader";
import { formSession, readForm, seeOther, withNote } from "@/lib/newsletters/readerRoutes";

// Signing out of a newsletter's pages: the session ends in the database and the cookie goes. The form's key keeps
// another site from signing a reader out.

export async function POST(request: Request, { params }: { params: Promise<{ pub: string }> }) {
  const { pub } = await params;
  const form = await readForm(request);
  const next = safeNext(pub, form.get("next"));
  const session = formSession(request, form);
  const db = serviceClient();
  if (!session || !db) return seeOther(`${linkBase()}${next}`);
  await db.rpc("reader_sign_out", { p_session: session });
  return seeOther(`${linkBase()}${withNote(next, "out")}`, [clearReaderCookie(pub)]);
}
