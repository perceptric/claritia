"use client";

// Landing pages (route "pages"): the list at /pages, one page's editor at /pages/<id>.

import type { ViewProps } from "../ui";
import { PageEditor } from "./PageEditor";
import { PagesList } from "./PagesList";

export function PagesView(props: ViewProps) {
  return props.id ? <PageEditor {...props} /> : <PagesList {...props} />;
}
