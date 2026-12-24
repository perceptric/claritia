// Wave 4, calculators (docs/form-templates.md): 100 price and savings calculators for jobs people ask "how much?"
// about first. Each is two pages: the questions that set the price with the price worked out live at the end, then
// where to send it, and most end with the team reaching out to confirm the exact price. No pictures.
import type { TemplateKind } from "../kinds.ts";
import type { FormTemplate, Industry, UseCase } from "../types.ts";
import { address, email, fullName, phone, tpl } from "./build.ts";

type Field = ReturnType<typeof fullName>;

export const ADDED = "2026-11-12";

/** A worked-out number from earlier answers by key: money in USD unless the format says otherwise. */
export const calc = (label: string, key: string, formula: string, format: "money" | "number" | "percent" = "money"): Field =>
  ({ kind: "calc", label, key, formula, format, ...(format === "money" ? { currency: "USD" } : {}) }) as Field;

/** Where a home job's estimate goes: the job's address too. The phone is asked for only when a crew calls on the day. */
export const homeWho = (calls = false): Field[] => [fullName(), email("Email"), phone("Phone", calls ? { required: true } : {}), address("Project address")];

type C = {
  cats: string;
  teams?: string;
  subs?: string;
  also?: Industry[];
  tags?: UseCase[];
  intro: string;
  title?: string;
  fields: Field[];
  who?: Field[];
  submit?: string;
  end?: [string, string];
  /** The kind of form, when it's more than a calculator (one that's mostly sliders). */
  kind?: TemplateKind;
  /** Months (1 to 12) when the template is in season. */
  seasons?: number[];
};

export function calcForm(id: string, industry: Industry, name: string, blurb: string, c: C): FormTemplate {
  return tpl(id, industry, name, c.tags ?? ["lead", "request"], blurb, {
    cats: c.cats,
    teams: c.teams ?? "sales",
    ...(c.subs ? { subs: c.subs } : {}),
    ...(c.also ? { also: c.also } : {}),
    ...(c.kind ? { kind: c.kind } : {}),
    ...(c.seasons ? { seasons: c.seasons } : {}),
    added: ADDED,
    intro: c.intro,
    pages: [
      { title: c.title ?? "Your project", fields: c.fields },
      { title: "Contact information", fields: c.who ?? [fullName(), email("Email"), phone()] },
    ],
    submit: c.submit ?? "Request estimate",
    end: { title: c.end?.[0] ?? "Your estimate will be sent to you shortly", text: c.end?.[1] ?? "We will contact you within one business day to review the details and confirm an exact price." },
  });
}
