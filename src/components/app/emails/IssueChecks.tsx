"use client";

// Before a newsletter issue goes (docs/newsletter-v2-plan.md W2.5), in the Send panel: every link checked, and a test
// to up to 5 addresses, the last ones kept on this computer. The canvas shows the issue on desktop and phone, in light
// and dark.

import { useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import type { EmailDoc } from "@/lib/design/email/doc";
import { checkLinks, MAX_TEST_ADDRESSES, testAddresses } from "@/lib/newsletters/links";
import { Check } from "../../Icons";
import { toast } from "../Toaster";
import { Button, errorText, postJson } from "../ui";

const SHOWN = 4;
const keyOf = (ws: string) => `clr:test-to:${ws}`;
const readKept = (ws: string) => {
  try {
    return typeof window === "undefined" ? "" : (window.localStorage.getItem(keyOf(ws)) ?? "");
  } catch {
    return "";
  }
};

export function IssueChecks({ session, ws, subject, doc }: { session: Session; ws: string; subject: string; doc: EmailDoc }) {
  const links = useMemo(() => checkLinks(doc), [doc]);
  const [all, setAll] = useState(false);
  const [to, setTo] = useState(() => readKept(ws));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const bad = links.filter((l) => !l.ok).length;
  const shown = all ? links : links.slice(0, SHOWN);
  const test = async () => {
    const parsed = testAddresses(to);
    if ("bad" in parsed) return setError(parsed.bad);
    setBusy(true);
    setError("");
    try {
      const r = await postJson<{ sent: number }>(session, "/api/email/test", { workspaceId: ws, subject, doc, to: parsed.ok });
      toast(`Test sent to ${r.sent === 1 ? parsed.ok[0] : `${r.sent} addresses`}`);
      try {
        window.localStorage.setItem(keyOf(ws), parsed.ok.join(", "));
      } catch {
        // Private windows can refuse storage; the test still went.
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Links" className="flex flex-col gap-2 rounded-[10px] bg-card px-4 py-3 shadow-rest">
        <span className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
          <span className="font-medium text-ink">Links</span>
          <span className="text-muted tabular-nums">{links.length ? (bad ? `${bad} to check` : "All OK") : "None"}</span>
        </span>
        {shown.length ? (
          <ul className="flex flex-col gap-1.5">
            {shown.map((l) => (
              <li key={l.url} className="flex min-w-0 items-start gap-2 text-[12.5px]">
                {l.ok ? <Check size={13} className="mt-0.5 shrink-0 text-signal" aria-hidden="true" /> : <span aria-hidden="true" className="mt-[6px] size-1.5 shrink-0 rounded-full bg-warning" />}
                <span className="flex min-w-0 flex-col">
                  <span title={l.url} className="truncate text-ink">
                    {l.url.replace(/^https?:\/\//, "")}
                  </span>
                  {l.ok ? <span className="sr-only">OK</span> : <span className="text-muted">Check this link: {l.why}</span>}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        {links.length > SHOWN ? (
          <button type="button" onClick={() => setAll((x) => !x)} className="self-start rounded-sm text-[12.5px] font-medium text-muted underline decoration-line-strong underline-offset-[3px] hover:text-ink focus-visible:shadow-focus">
            {all ? "Show fewer" : `Show all ${links.length}`}
          </button>
        ) : null}
      </section>
      <section aria-label="Send a test" className="flex flex-col gap-1.5">
        <label htmlFor="issue-test-to" className="text-[12.5px] font-medium text-body">
          Send a test to up to {MAX_TEST_ADDRESSES}
        </label>
        <span className="flex flex-wrap gap-2">
          <input id="issue-test-to" value={to} onChange={(e) => setTo(e.target.value)} placeholder="ana@acme.com, ben@acme.com" className="h-9 min-w-0 flex-1 basis-48 rounded-md bg-card px-3 text-[13px] text-ink shadow-input outline-none placeholder:text-faint" />
          <Button variant="ghost" onClick={() => void test()} busy={busy}>
            Send test
          </Button>
        </span>
        {error ? <span className="text-[12.5px] text-rose">{error}</span> : null}
      </section>
    </div>
  );
}
