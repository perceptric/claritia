import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { tagLink, readLinkTags } from "@/lib/email/utm";
import { serviceClient } from "@/lib/serviceClient";
import { meetingOf } from "@/lib/workflows/meeting";
import { MeetingCalendar } from "./MeetingCalendar";

// /m/<token> (docs/b2b-workflows.md): where the calendar link of a follow-up email opens. The team's own calendar on a
// page with their logo; a booking here ends the follow-ups. Always light, like the calendars themselves.

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Meeting", description: undefined, robots: { index: false, follow: false }, referrer: "no-referrer" };

const LIGHT = `document.documentElement.dataset.theme="light"`;

export default async function MeetingPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = serviceClient();
  const m = db ? await meetingOf(db, token) : null;
  if (!db || !m) notFound();
  const tags = await db.rpc("email_link_tags", { p_message: m.message }).then(
    (r) => (r.error ? null : readLinkTags(r.data)),
    () => null,
  );
  const url = tags ? tagLink(m.url, tags) : m.url;
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: LIGHT }} />
      <main className="mx-auto flex min-h-dvh w-full max-w-[1060px] flex-col gap-4 px-4 py-6 text-ink sm:py-8">
        {m.logo || m.team ? (
          <header className="flex min-w-0 items-center justify-center">
            {m.logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- the team's own logo, on any host
              <img src={m.logo} alt={m.team ?? "Logo"} className="max-h-[36px] max-w-[200px] object-contain" />
            ) : (
              <span className="min-w-0 text-[18px] font-semibold break-words">{m.team}</span>
            )}
          </header>
        ) : null}
        <MeetingCalendar token={token} url={url} first={m.first_name ?? ""} last={m.last_name ?? ""} email={m.email} />
      </main>
    </>
  );
}
