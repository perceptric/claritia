"use client";

// Templates › Emails (docs/email-templates-plan.md, docs/templates-page.md): every email template in the workspace's
// own brand. On the left: all of them, then each use case and industry. A card opens on a page of its own
// (EmailTemplatePage in emails/templates/TemplateGallery.tsx): Use template has Tia write it in the business's words,
// saves it as a draft and opens it in the email editor. Nothing here sends.
// The website links here: ?use=<use case>, ?industry=<industry>, and /templates/emails/<template>.

import { useMemo, useState } from "react";
import { EMAIL_TEMPLATES, emailTemplateBySlug } from "@/lib/design/email/gallery/catalog";
import { browse, caseLabel, industryLabel, menuChoices, NO_PICKS, type EmailPicks } from "@/lib/design/email/gallery/filter";
import { USE_CASES, type EmailTemplate, type UseCaseId } from "@/lib/design/email/gallery/types";
import { INDUSTRIES, type Industry } from "@/lib/forms/gallery/types";
import { Grid } from "../../Icons";
import { useTemplateBrand } from "../emails/templates/brand";
import { TemplateCard } from "../emails/templates/TemplateCards";
import { EmailTemplatePage } from "../emails/templates/TemplateGallery";
import { Button, Empty, type ViewProps } from "../ui";
import { createSend } from "../workflows/NewWorkflow";
import { Gallery, Tiles, useAddress } from "./Gallery";
import { USE_CASE_ICONS } from "./rowIcons";

function picksFromAddress(): EmailPicks {
  if (typeof window === "undefined") return NO_PICKS;
  const q = new URLSearchParams(window.location.search);
  const use = USE_CASES.find((u) => u.id === q.get("use"));
  const industry = INDUSTRIES.find((i) => i.value === q.get("industry"));
  return { useCase: use ? [use.id] : [], industry: industry ? [industry.value] : [] };
}

export function EmailTemplates({ sb, session, ws, navigate, open: start }: ViewProps & { open: string | null }) {
  const brand = useTemplateBrand(sb, ws.id, ws.name);
  const [picks, setPicks] = useState<EmailPicks>(picksFromAddress);
  const [text, setText] = useState("");
  const [open, setOpen] = useState<EmailTemplate | null>(() => emailTemplateBySlug(start ?? "") ?? null);
  const list = useMemo(() => browse(picks, text), [picks, text]);
  const choices = useMemo(() => menuChoices(picks, text), [picks, text]);
  const [use] = picks.useCase;
  const [industry] = picks.industry;
  useAddress(open ? `emails/${open.slug}` : "emails", open ? {} : { use, industry });

  const clear = () => {
    setPicks(NO_PICKS);
    setText("");
  };
  const onPick = (key: string) => {
    if (key === "all") return clear();
    const [menu, v] = key.split(":") as ["use" | "industry", string];
    if (menu === "use") setPicks({ ...picks, useCase: use === v ? [] : [v as UseCaseId] });
    else setPicks({ ...picks, industry: industry === v ? [] : [v as Industry] });
  };
  const words = [use && caseLabel(use), industry && industryLabel(industry)].filter(Boolean);

  return (
    <>
      <Gallery
        top={[{ key: "all", label: "All templates", count: EMAIL_TEMPLATES.length, on: !words.length, icon: <Grid /> }]}
        groups={[
          { label: "Use case", any: "Any use case", choices: choices.useCase.map((c) => ({ key: `use:${c.value}`, label: c.label, count: c.count, on: use === c.value, icon: USE_CASE_ICONS[c.value as UseCaseId] })) },
          { label: "Industry", any: "Any industry", choices: choices.industry.map((c) => ({ key: `industry:${c.value}`, label: c.label, count: c.count, on: industry === c.value })) },
        ]}
        onPick={onPick}
        heading={words.join(", ") || "All templates"}
        count={list.length}
        search={{ value: text, onChange: setText, placeholder: "Search email templates" }}
      >
        {list.length ? (
          <Tiles key={`${use}:${industry}:${text}`} list={list}>
            {(t) => <TemplateCard key={t.slug} t={t} brand={brand} onPick={() => setOpen(t)} />}
          </Tiles>
        ) : (
          <Empty
            drawing="nomatch"
            title="No matches"
            action={
              <Button variant="ghost" onClick={clear}>
                Clear filters
              </Button>
            }
          />
        )}
      </Gallery>
      {open ? (
        <EmailTemplatePage
          key={open.slug}
          t={open}
          brand={brand}
          session={session}
          ws={ws.id}
          onMade={async (e) => {
            const to = await createSend(sb, ws.id, null, e);
            navigate(to.route, to.id);
          }}
          onBack={() => setOpen(null)}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </>
  );
}
