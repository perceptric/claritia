// Reading a show-if (data-cl-show-if): clauses joined with and / or. An answer can have either word in it, as in
// plan == 'Setup and support', so the words inside quotes never split. One reader for the form script, the Studio and
// the checks.

const QUOTED = /[\s=<>(,](?:'[^']*'|"[^"]*")/g;

/** A show-if cut at each "and" or "or" that joins two clauses. */
export function splitIf(expr: string, word: "and" | "or"): string[] {
  // The same text with the quoted answers blotted out, so places match.
  const plain = expr.replace(QUOTED, (m) => m[0] + "_".repeat(m.length - 1));
  const out: string[] = [];
  let from = 0;
  for (const m of plain.matchAll(word === "or" ? /\s+or\s+/gi : /\s+and\s+/gi)) {
    out.push(expr.slice(from, m.index));
    from = m.index + m[0].length;
  }
  out.push(expr.slice(from));
  return out;
}

/** Every clause in a show-if, in order. */
export const clausesOf = (expr: string): string[] => splitIf(expr, "or").flatMap((p) => splitIf(p, "and")).map((c) => c.trim());
