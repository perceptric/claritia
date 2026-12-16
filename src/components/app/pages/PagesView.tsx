"use client";

// Landing pages (route "pages"): the list at /pages, Where pages live at /pages/sites, one page's editor at /pages/<id>.

import { pagesPage } from "@/lib/nav";
import type { ViewProps } from "../ui";
import { PageEditor } from "./PageEditor";
import { PagesList } from "./PagesList";
import { SitesView } from "./SitesView";

export function PagesView(props: ViewProps) {
  const p = pagesPage(props.id);
  if (p.page === "sites") return <SitesView {...props} />;
  return p.page === "page" ? <PageEditor {...props} id={p.id} /> : <PagesList {...props} />;
}
