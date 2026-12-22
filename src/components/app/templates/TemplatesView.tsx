"use client";

// Templates (docs/templates-page.md): every form and email template on one page with two sections, Forms and Emails.
// Both use the same layout (Gallery.tsx): what to browse on the left, the cards on the right, and a page of its own
// for the template that's open. Each section loads when it's opened. Addresses: /templates/forms and
// /templates/emails, and a template under each. The old ones (/forms/templates, /emails/templates) open here too.

import { lazy, Suspense, useEffect, useState } from "react";
import { templatesPage } from "@/lib/nav";
import { FormIcon, Mail } from "../../Icons";
import { Loading, Page, Section, type ViewProps } from "../ui";
import { NAVIGATE_EVENT } from "../wizardStack";

const FormTemplates = lazy(() => import("./FormTemplates").then((m) => ({ default: m.FormTemplates })));
const EmailTemplates = lazy(() => import("./EmailTemplates").then((m) => ({ default: m.EmailTemplates })));

export function TemplatesView(props: ViewProps) {
  const { section, open } = templatesPage(props.id);
  // What's picked and opened is kept in the address, so every move to an address starts the section over from it: a click
  // on Templates in the sidebar, or on a section, shows all of it again.
  const [moves, setMoves] = useState(0);
  useEffect(() => {
    const moved = () => setMoves((n) => n + 1);
    window.addEventListener(NAVIGATE_EVENT, moved);
    window.addEventListener("popstate", moved);
    return () => {
      window.removeEventListener(NAVIGATE_EVENT, moved);
      window.removeEventListener("popstate", moved);
    };
  }, []);
  const Open = section === "emails" ? EmailTemplates : FormTemplates;
  return (
    <Section
      nav={{
        title: "Templates",
        tabs: [
          { value: "forms", label: "Forms", icon: <FormIcon /> },
          { value: "emails", label: "Emails", icon: <Mail /> },
        ],
        current: section,
        onPick: (v) => props.navigate("templates", v),
      }}
    >
      <Suspense
        fallback={
          <Page title="Templates">
            <Loading />
          </Page>
        }
      >
        <Open key={`${props.id}:${moves}`} {...props} open={open ?? null} />
      </Suspense>
    </Section>
  );
}
