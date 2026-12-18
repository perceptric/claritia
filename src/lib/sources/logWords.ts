// The sync log in words (docs/salesforce-hygiene-plan.md H2): pure, so tests/fieldRules.test.ts can read it.

type Values = Record<string, unknown> | null | undefined;

/** "title: Sales → Head of sales", one per changed field; values are shown as text, a missing one as "–". */
export function changeLines(before: Values, after: Values): string[] {
  return Object.keys(after ?? {}).map((k) => `${k}: ${String(before?.[k] ?? "–")} → ${String(after?.[k] ?? "–")}`);
}
