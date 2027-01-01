"use client";

import type { Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { Logo } from "../Logo";
import { BrandLogo } from "./BrandLogo";
import { WizardFrame, WizardScreen } from "./Wizard";
import { ConnectPicture } from "./WizardPictures";
import { Button, ErrorNote, errorText, postJson, type Workspace } from "./ui";

// The approve screen an app's sign-in opens (/oauth/authorize, src/lib/oauth/clients.ts): Zapier, Make or
// Activepieces, or an MCP app like ChatGPT or Claude (which names itself, so its return address shows too), asks to
// use this workspace. Its key has full access (oauth_key_make), so the screen says so. Allow sends the person back with a
// one-time code; Cancel sends them back with access_denied.

type Client = { id: string; name: string; domain: string; public?: boolean };

export function OAuthApprove({ session, ws }: { session: Session; ws: Workspace }) {
  const [query] = useState(() => Object.fromEntries(new URLSearchParams(window.location.search)));
  const [client, setClient] = useState<Client | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"" | "allow" | "deny">("");

  useEffect(() => {
    postJson<{ client: Client }>(session, "/api/oauth/approve", { ...query, action: "check" })
      .then((r) => setClient(r.client))
      .catch((e) => setError(errorText(e)));
  }, [session, query]);

  const go = async (action: "allow" | "deny") => {
    setBusy(action);
    setError("");
    try {
      const r = await postJson<{ redirect: string }>(session, "/api/oauth/approve", { ...query, action, workspaceId: ws.id });
      window.location.assign(r.redirect);
    } catch (e) {
      setError(errorText(e));
      setBusy("");
    }
  };

  return (
    <main className="h-dvh bg-card">
      <WizardFrame
        name="Connect app"
        mark={<Logo />}
        stepKey="approve"
        stage={<ConnectPicture apps={client ? [{ key: client.id, logo: <BrandLogo domain={client.domain} name={client.name} size={48} />, name: client.name, line: client.public ? client.domain : undefined }] : []} />}
      >
        <WizardScreen
          title={client ? `Connect ${client.name}` : error ? "This app can't be connected" : "Connect app"}
          sub={client ? `${client.name} will have full access to ${ws.name}: everything you can see and change, including contacts and sending emails.` : undefined}
          foot={
            error && !client ? undefined : (
            <>
              <Button disabled={!client || !!busy} busy={busy === "allow"} onClick={() => void go("allow")}>
                {busy === "allow" ? "Connecting" : "Allow"}
              </Button>
              <Button variant="plain" disabled={!client || !!busy} busy={busy === "deny"} onClick={() => void go("deny")}>
                Cancel
              </Button>
            </>
            )
          }
        >
          <div className="flex min-w-0 flex-col gap-1.5 text-[14px] text-muted">
            {client?.public ? <p className="wrap-anywhere">Returns to {client.domain}</p> : null}
            <p className="wrap-anywhere">Signed in as {session.user.email}</p>
            <ErrorNote message={error} className="mt-2" />
          </div>
        </WizardScreen>
      </WizardFrame>
    </main>
  );
}
