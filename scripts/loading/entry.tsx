// Loading and empty screens for scripts/loading-check.ts, in the app's own page frame: ?at=code (a page's code loads),
// data (its data loads), handover (code, then data), empty (a first screen), panel (a small box), open (the app opens).
// ?dark=1 opens it dark, ?hue= picks the section.

import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { PageLookProvider } from "../../src/components/app/Hue";
import { Throbber } from "../../src/components/app/Throbber";
import { ToolIntro } from "../../src/components/app/ToolIntro";
import { Button, Loading, Page } from "../../src/components/app/ui";
import { FormIcon } from "../../src/components/Icons";

const search = new URLSearchParams(location.search);
const at = search.get("at") ?? "code";
document.documentElement.dataset.theme = search.get("dark") ? "dark" : "light";

function App() {
  const [ready, setReady] = useState(at !== "handover");
  useEffect(() => {
    if (!ready) setTimeout(() => setReady(true), 900);
  }, [ready]);
  if (at === "open") return <main className="flex min-h-screen items-center justify-center"><Throbber size={128} /></main>;
  const data = <Page title="Workflow"><Loading /></Page>;
  return (
    <div className="flex h-screen bg-shell p-2">
      <main data-page="" data-dock="" className="relative min-h-0 min-w-0 flex-1 overflow-hidden rounded-xl bg-card shadow-rest">
        <PageLookProvider look={{ hue: (search.get("hue") ?? "amber") as never, icon: <FormIcon size={16} /> }}>
          {at === "code" || !ready ? <Loading /> : at === "empty" ? (
            <Page title="Forms"><ToolIntro drawing="forms" title="Turn visitors into leads" action={<Button>New form</Button>} /></Page>
          ) : at === "panel" ? (
            <Page title="Forms"><div id="panel" className="w-[320px] rounded-xl shadow-rest"><Loading /></div></Page>
          ) : data}
        </PageLookProvider>
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
