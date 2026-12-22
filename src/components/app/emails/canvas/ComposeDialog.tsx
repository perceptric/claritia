"use client";

// New email (docs/email-studio-plan.md Part 8): the person says what it's about and Tia writes the whole email in the
// brand (compose_email in src/lib/design/email/chat.ts), or they pick a template (docs/email-templates-plan.md). Start
// blank skips both.

import { useState } from "react";
import { BoxIcon } from "../../fieldIcons";
import { AiAvatar } from "../../Ai";
import type { TemplateBrand } from "../templates/brand";
import { Suggested } from "../templates/lazy";
import { Button, ErrorNote } from "../../ui";
import { Wizard } from "../../Wizard";
import { MailPicture } from "../../WizardPictures";

export function ComposeDialog({ busy, error, onWrite, onBlank, onClose, brand, onTemplate }: { busy: boolean; error: string | null; onWrite: (about: string) => void; onBlank: () => void; onClose: () => void; brand: TemplateBrand | null; /** Opens the template gallery, on one template or on all of them. */ onTemplate: (slug: string | null) => void }) {
  const [about, setAbout] = useState("");
  const close = () => !busy && onClose();
  return (
    <Wizard
      name="New email"
      label="New email"
      title="Describe the email"
      stage={<MailPicture from={null} subject={about.trim().split("\n")[0].slice(0, 90)} />}
      art={<AiAvatar size={48} working={busy} />}
      onClose={close}
      footer={
        <>
          <Button type="submit" form="compose-email" busy={busy} disabled={!about.trim()}>
            {busy ? "Tia is writing…" : "Write it"}
          </Button>
          <Button variant="ghost" disabled={busy} onClick={onBlank}>
            Start blank
          </Button>
          {busy ? null : <Suggested brand={brand} sends="you" onPick={onTemplate} onAll={() => onTemplate(null)} />}
        </>
      }
    >
      <form
        id="compose-email"
        onSubmit={(e) => {
          e.preventDefault();
          if (about.trim() && !busy) onWrite(about.trim());
        }}
      >
        <BoxIcon label="Email" tall>
          <textarea
            autoFocus
            value={about}
            disabled={busy}
            onChange={(e) => setAbout(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && about.trim() && !busy) onWrite(about.trim());
            }}
            placeholder="Who it's for, and where the button goes"
            rows={5}
            maxLength={2000}
            aria-label="What the email is about"
            className="w-full resize-none rounded-lg bg-card pr-3.5 pl-10 py-3 text-[14px] leading-relaxed shadow-input outline-none placeholder:text-faint focus:shadow-input-hover disabled:opacity-60"
          />
        </BoxIcon>
        <ErrorNote message={error ?? ""} className="mt-3" />
      </form>
    </Wizard>
  );
}
