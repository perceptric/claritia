"use client";

// A starter kit on a page of its own (docs/form-templates.md): the 3 to 5 forms a kind of business needs first, and one
// button that makes them all, on one page or in pages as the cards show them. Each form can be opened on its own.

import { useState } from "react";
import type { Kit } from "@/lib/forms/gallery/kits";
import type { PagesMode } from "@/lib/forms/gallery/pages";
import type { FormTemplate } from "@/lib/forms/gallery/types";
import { ChevronRight } from "../../Icons";
import { OwnAiButton } from "../forms/OwnAi";
import { Button, ErrorNote, errorText, postJson, type ViewProps } from "../ui";
import { Wizard } from "../Wizard";
import { FormThumb } from "./formParts";
import { formsChanged } from "./formsChanged";

export function KitPage({ k, forms, pages, ws, session, navigate, onClose, onPick }: ViewProps & { k: Kit; forms: FormTemplate[]; pages: PagesMode; onClose: () => void; onPick: (t: FormTemplate) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const add = async () => {
    setBusy(true);
    setError("");
    try {
      await postJson<{ ids: string[]; failed: string[] }>(session, "/api/forms/templates/kit", { workspaceId: ws.id, kit: k.id, pages });
      formsChanged(ws.id);
      navigate("forms");
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  return (
    <Wizard
      name="Starter kits"
      title={k.name}
      sub={`A set of ${forms.length} forms, created together.`}
      onClose={() => !busy && onClose()}
      stage={
        <div data-pages={pages} className="grid w-full content-start gap-4 p-6 [--fc-height:250px] @[1100px]:grid-cols-2">
          {forms.map((t) => (
            <FormThumb key={t.id} t={t} className="overflow-hidden rounded-[10px] shadow-rest" />
          ))}
        </div>
      }
      footer={
        <Button onClick={() => void add()} busy={busy}>
          {busy ? "Creating…" : `Add ${forms.length} forms`}
        </Button>
      }
    >
      <ul aria-label="Included forms" className="flex flex-col divide-y divide-line rounded-xl bg-card shadow-input">
        {forms.map((t) => (
          <li key={t.id}>
            <button type="button" disabled={busy} onClick={() => onPick(t)} aria-label={`Preview ${t.name}`} className="flex w-full items-center gap-3 px-4 py-3 text-left first:rounded-t-xl hover:bg-hover focus-visible:shadow-focus">
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-[14px] font-semibold text-ink">{t.name}</span>
                <span className="text-[13px] text-muted">{t.blurb}</span>
              </span>
              <ChevronRight size={16} className="shrink-0 text-faint" />
            </button>
          </li>
        ))}
      </ul>
      <span className="mt-4 flex">
        <OwnAiButton />
      </span>
      <ErrorNote message={error} className="mt-4" />
    </Wizard>
  );
}
