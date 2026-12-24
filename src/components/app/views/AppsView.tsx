"use client";

// Apps (docs/apps-page.md): every tool Claritia connects to. This holds what's typed, the apps that connect from their
// own side (AI assistants, the API) and Request app; the connecting is SourcesSettings in apps mode, and the layout is
// AppsDirectory. /apps/<shelf> opens a shelf, /apps/connected and /apps/migrate their own parts.

import { useState } from "react";
import { appsId, appsPick, type AppsPick } from "@/lib/sources/shelves";
import { Code } from "../../Icons";
import { BrandLogo } from "../BrandLogo";
import { Button, must, Page, useLoad, type ViewProps } from "../ui";
import { AppTile } from "./AppPieces";
import { lineOf, type AppItem } from "./AppsDirectory";
import { ASSISTANTS, AssistantSheet, type Assistant } from "./Assistants";
import { MoveApps } from "./MoveApps";
import { RequestApp } from "./RequestApp";
import { SourcesSettings } from "./SourcesSettings";

const LOGO = 36;

export function AppsView(props: ViewProps) {
  const { sb, session, ws, role, navigate } = props;
  const [q, setQ] = useState("");
  const pick = appsPick(props.id);
  const [assistant, setAssistant] = useState<Assistant | null>(null);
  const [asking, setAsking] = useState(false);
  const picked = useLoad(async () => ((must(await sb.from("workspaces").select("picked_tools").eq("id", ws.id).maybeSingle()) as { picked_tools?: string[] } | null)?.picked_tools ?? []), ws.id);
  const go = (p: AppsPick) => {
    if (p !== pick) navigate("apps", appsId(p));
    document.querySelector("[data-page-body]")?.scrollTo({ top: 0 });
  };
  const toKeys = () => navigate("settings", "keys");
  // Claude, ChatGPT and the coding tools connect from their side; the API takes a key from Settings.
  const more: AppItem[] = [
    ...ASSISTANTS.map((a) => ({
      key: a.id,
      name: a.name,
      shelf: "ai" as const,
      on: false,
      card: (
        <AppTile key={a.id} logo={<BrandLogo domain={a.domain} name={a.name} size={LOGO} />} name={a.name} line={lineOf(a.id)} onOpen={() => setAssistant(a)}>
          <Button variant="ghost" size="sm" onClick={() => setAssistant(a)}>
            Set up
          </Button>
        </AppTile>
      ),
    })),
    {
      key: "api",
      name: "API",
      shelf: "ai",
      on: false,
      card: (
        <AppTile
          key="api"
          logo={
            <span className="flex size-9 shrink-0 items-center justify-center bg-paper text-ink">
              <Code size={16} />
            </span>
          }
          name="API"
          line={lineOf("api")}
          onOpen={toKeys}
        >
          <Button variant="ghost" size="sm" onClick={toKeys}>
            API keys
          </Button>
        </AppTile>
      ),
    },
  ];

  return (
    <Page
      title="Apps"
      flush
      actions={
        <Button variant="ghost" onClick={() => setAsking(true)}>
          Request app
        </Button>
      }
    >
      <SourcesSettings
        sb={sb}
        session={session}
        ws={ws}
        role={role}
        onBilling={() => navigate("settings", "billing")}
        onAudience={(view) => navigate("emails", `audiences/ready/${view}`)}
        apps={{ pick, onPick: go, q, onSearch: setQ, onRequest: () => setAsking(true), picked: picked.data ?? [], pickedReady: !!picked.data || !!picked.error, more, migrate: <MoveApps {...props} /> }}
      />
      {assistant ? <AssistantSheet a={assistant} onClose={() => setAssistant(null)} /> : null}
      {asking ? <RequestApp session={session} wsId={ws.id} initial={q.trim()} onClose={() => setAsking(false)} /> : null}
    </Page>
  );
}
