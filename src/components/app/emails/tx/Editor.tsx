"use client";

// One transactional email (docs/transactional-build.md): the email canvas with just that email on it, and its
// Settings, API and test in the header. A line under the header says when its domain can't send yet.

import { useState } from "react";
import { filledSample } from "@/lib/emails/txWords";
import { neededData } from "@/lib/workflows/merge";
import { Settings } from "../../../Icons";
import { Button, type ViewProps } from "../../ui";
import { EmailCanvasPage } from "../canvas/EmailCanvasPage";
import { sourceHtml } from "../canvas/preview";
import { ApiSheet } from "./ApiSheet";
import { SettingsSheet } from "./SettingsSheet";
import { TestSheet } from "./TestSheet";
import { Notice, senderOf, useKits, useSendingDomains, useTxEmails, useTxRow, useTxUsage } from "./shared";

export function Editor(props: ViewProps & { open: string }) {
  const { sb, session, ws, role, navigate, open } = props;
  const emails = useTxEmails(sb, ws.id);
  const usage = useTxUsage(sb, ws.id);
  const domains = useSendingDomains(sb, ws.id);
  const kits = useKits(sb, ws.id);
  const row = useTxRow(sb, ws.id, open);
  const [sheet, setSheet] = useState<"settings" | "api" | "test" | null>(null);
  const e = emails.data?.find((x) => x.id === open) ?? null;
  const host = e ? senderOf(e, usage.data).email.split("@").at(-1) : "";
  const show = (s: "settings" | "api" | "test") => {
    // What the sheets read may have changed on the canvas since.
    row.reload();
    setSheet(sheet === s ? null : s);
  };
  const close = () => setSheet(null);
  const d = row.data;
  const sample = d && sheet === "api" ? filledSample(d.sample_data, neededData(d.subject, d.preheader ?? "", sourceHtml(d, kits.data ?? []))) : null;
  const notice = !e ? null : e.sender_state === "no_domain" ? (
    <Notice
      action={
        <Button size="sm" variant="ghost" onClick={() => navigate("emails", "domains")}>
          Open Domains
        </Button>
      }
    >
      <b className="font-medium">{host}</b> isn&apos;t verified, so this email can&apos;t be sent yet.
    </Notice>
  ) : e.sender_state === "no_sender" ? (
    <Notice
      action={
        <Button size="sm" variant="ghost" onClick={() => show("settings")}>
          Open Settings
        </Button>
      }
    >
      Select a sender for this email.
    </Notice>
  ) : null;
  const actions = (
    <>
      <Button variant="ghost" icon={<Settings size={14} />} onClick={() => show("settings")}>
        Settings
      </Button>
      <Button variant="ghost" onClick={() => show("api")}>
        API
      </Button>
      <Button onClick={() => show("test")}>Send test</Button>
    </>
  );
  return (
    <>
      <EmailCanvasPage {...props} groupId={`tx:${open}`} pick={open} tx={{ actions, notice, marketing: !!e?.marketing }} />
      {sheet === "settings" && e && usage.data && domains.data && row.data ? <SettingsSheet key={`${e.id}:${row.data.id}`} sb={sb} ws={ws} role={role} navigate={navigate} email={e} usage={usage.data} domains={domains.data} row={row.data} kits={kits.data ?? []} onClose={close} /> : null}
      {sheet === "api" && e ? <ApiSheet session={session} ws={ws} role={role} email={e} sample={sample} onClose={close} /> : null}
      {sheet === "test" && e && row.data ? <TestSheet sb={sb} session={session} ws={ws} navigate={navigate} email={e} sample={row.data.sample_data} onClose={close} /> : null}
    </>
  );
}
