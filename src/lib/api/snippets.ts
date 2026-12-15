// The send call in curl, Node, Python and PHP (T11): the transactional email's API panel and /docs/api, filled with
// the email's ID and its sample event. Runs anywhere.

export type SnippetLang = "curl" | "node" | "python" | "php";
export const SNIPPET_LANGS: { id: SnippetLang; label: string }[] = [
  { id: "curl", label: "curl" },
  { id: "node", label: "Node" },
  { id: "python", label: "Python" },
  { id: "php", label: "PHP" },
];

const INDENT = 2;
const json = (v: unknown, pad = 0) => JSON.stringify(v, null, INDENT).replace(/\n/g, `\n${" ".repeat(pad)}`);

/** Python's literal for a JSON value: true, false and null spelled its way. */
function py(v: unknown, pad = 0): string {
  return json(v, pad).replace(/(?<=[:[,\s])(true|false|null)(?=[,\s\]}]|$)/g, (m) => ({ true: "True", false: "False", null: "None" })[m as "true" | "false" | "null"]);
}

/** PHP's array literal for a JSON object. */
function php(v: unknown, pad = 0): string {
  const sp = (n: number) => " ".repeat(n);
  if (v === null) return "null";
  if (Array.isArray(v)) return `[${v.map((x) => php(x, pad)).join(", ")}]`;
  if (typeof v === "object") {
    const rows = Object.entries(v as Record<string, unknown>).map(([k, x]) => `${sp(pad + 4)}${JSON.stringify(k).replace(/^"|"$/g, "'")} => ${php(x, pad + 4)},`);
    return rows.length ? `[\n${rows.join("\n")}\n${sp(pad)}]` : "[]";
  }
  if (typeof v === "string") return `'${v.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
  return String(v);
}

/** The call to send this email to one address, in one language. */
export function sendSnippet(lang: SnippetLang, o: { base: string; email: string; data: Record<string, unknown>; to?: string }): string {
  const url = `${o.base.replace(/\/$/, "")}/api/v1/emails/send`;
  const body = { email: o.email, to: o.to ?? "ana@example.com", data: o.data };
  switch (lang) {
    case "curl":
      return `curl ${url} \\\n  -H "Authorization: Bearer $CLARITIA_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '${json(body, 2).replace(/'/g, "'\\''")}'`;
    case "node":
      return `const res = await fetch("${url}", {\n  method: "POST",\n  headers: {\n    Authorization: \`Bearer \${process.env.CLARITIA_KEY}\`,\n    "Content-Type": "application/json",\n  },\n  body: JSON.stringify(${json(body, 2)}),\n});\nconst send = await res.json();`;
    case "python":
      return `import os, requests\n\nres = requests.post(\n    "${url}",\n    headers={"Authorization": f"Bearer {os.environ['CLARITIA_KEY']}"},\n    json=${py(body, 4)},\n)\nsend = res.json()`;
    case "php":
      return `<?php\n$ch = curl_init('${url}');\ncurl_setopt_array($ch, [\n    CURLOPT_POST => true,\n    CURLOPT_RETURNTRANSFER => true,\n    CURLOPT_HTTPHEADER => [\n        'Authorization: Bearer ' . getenv('CLARITIA_KEY'),\n        'Content-Type: application/json',\n    ],\n    CURLOPT_POSTFIELDS => json_encode(${php(body, 4)}),\n]);\n$send = json_decode(curl_exec($ch), true);`;
  }
}
