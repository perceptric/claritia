// The forms a workflow's emails open (docs/b2b-workflows.md): a form at its own address, /f/<id>. A draft form opens
// nothing, so the checklist lists it and Publish waits for it. Browser and server.

import { emailSteps } from "./stepEmails.ts";
import type { Body } from "./types.ts";

/** A form's address, from the app's own. */
export const formUrl = (base: string, id: string): string => `${base.replace(/\/+$/, "")}/f/${id}`;

/** The ids of the forms its emails link to, each once. */
export function linkedForms(body: Body): string[] {
  const words = emailSteps(body).map((s) => JSON.stringify(s.email)).join("\n");
  // https://app.example.com/f/11111111-1111-4111-8111-111111111111
  // https://regex101.com/?regex=%5C%2Ff%5C%2F(%5B0-9a-f%5D%7B8%7D(%3F%3A-%5B0-9a-f%5D%7B4%7D)%7B3%7D-%5B0-9a-f%5D%7B12%7D)&testString=https%3A%2F%2Fapp.example.com%2Ff%2F11111111-1111-4111-8111-111111111111
  return [...new Set([...words.matchAll(/\/f\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})/gi)].map((m) => m[1]!.toLowerCase()))];
}
