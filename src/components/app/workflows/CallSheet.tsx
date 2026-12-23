"use client";

// The API button on an event trigger (docs/transactional-workflows.md): the call that starts this workflow, ready to
// paste, with the details its emails use filled with samples. A key made here can only send events.

import { useState } from "react";
import { eventSnippet, SNIPPET_LANGS, type SnippetLang } from "@/lib/api/snippets";
import { exampleCall } from "@/lib/workflows/tx";
import type { Body } from "@/lib/workflows/types";
import { NewKey } from "../emails/tx/ApiSheet";
import { CodeBox } from "../SharePieces";
import { Sheet } from "../Sheet";
import { Button, Segmented, type ViewProps } from "../ui";

export function CallSheet({ session, ws, role, body, onClose }: Pick<ViewProps, "session" | "ws" | "role"> & { body: Body; onClose: () => void }) {
  const [lang, setLang] = useState<SnippetLang>("curl");
  const [making, setMaking] = useState(false);
  const call = exampleCall(body);
  // Its own page, in place of the sheet.
  if (making) return <NewKey session={session} ws={ws} scope="events:write" onClose={() => setMaking(false)} />;
  return (
    <Sheet title={`Send ${call.event}`} wide onClose={onClose}>
      <div className="flex min-w-0 flex-col gap-5 p-5">
        <CodeBox
          code={eventSnippet(lang, window.location.origin, call)}
          tall
          bar={<Segmented<SnippetLang> size="sm" label="Language" value={lang} onChange={setLang} options={SNIPPET_LANGS.map((l) => ({ value: l.id, label: l.label }))} />}
        />
        <div className="flex flex-wrap items-center gap-2">
          {role === "owner" ? (
            <Button size="sm" variant="ghost" onClick={() => setMaking(true)}>
              New key
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" onClick={() => window.open("/docs/api#events", "_blank", "noopener")}>
            Open API docs
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
