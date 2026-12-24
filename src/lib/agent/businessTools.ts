import "server-only";
import type { ApiCaller } from "../apiAuth.ts";
import { businessMap, findItems, linkWords, suggestItems } from "../business/server.ts";
import { isItemKind, isLinkKind, ITEM_KINDS, KIND_WORD, LINK_KINDS, LINKS, linksOf, NAME_MAX, SUMMARY_MAX, type BusinessItem, type FoundItem, type FoundLink } from "../business/types.ts";
import { UserError } from "../errors.ts";
import { ToolError, type Tool } from "../mcpProtocol.ts";

// Tia's tools for the business map (docs/tia-business-map-plan.md Part 2). She reads it and suggests to it; only a person confirms,
// in Settings › Business, and the database refuses anyone else (235_business_map.sql).

const HREF = "/settings/business";
const SUGGEST_MAX = 20;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max).trim() : "");
const state = (i: BusinessItem) => (i.status === "confirmed" ? "" : " [suggested, not confirmed]");
const rows = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object").slice(0, SUGGEST_MAX) : []);

export const businessTools: Tool<ApiCaller>[] = [
  {
    name: "business_find",
    title: "Find on the business map",
    description:
      "Search this business's map: its offers, audiences, problems, proof, competitors and goals. Your instructions already hold the main ones, so use this when they say there's more, or for one that's missing there. Leave out words to list a type.",
    inputSchema: { type: "object", properties: { words: { type: "string" }, type: { type: "string", enum: [...ITEM_KINDS] } } },
    readOnly: true,
    async run(ctx, a) {
      const m = await businessMap(ctx.sb, ctx.workspaceId);
      const r = findItems(m, text(a.words, NAME_MAX), isItemKind(a.type) ? a.type : undefined);
      if (!r.total) return { text: "None found on the business map.", data: { items: [], total: 0 } };
      const lines = r.items.map((i) => {
        const joined = linkWords(i, m);
        return `- ${KIND_WORD[i.kind]}: ${i.name}${i.summary ? `: ${i.summary}` : ""}${joined ? ` (${joined})` : ""}${state(i)}`;
      });
      return { text: [`${r.total} found${r.total > r.items.length ? `, the first ${r.items.length} shown` : ""}.`, ...lines].join("\n"), data: r };
    },
  },
  {
    name: "business_get",
    title: "Open an item on the business map",
    description: "Everything the map holds about one item, by its exact name: what it is, all it connects to and where it came from. Use business_find first when you aren't sure of the name.",
    inputSchema: { type: "object", properties: { name: { type: "string" }, type: { type: "string", enum: [...ITEM_KINDS] } }, required: ["name"] },
    readOnly: true,
    async run(ctx, a) {
      const m = await businessMap(ctx.sb, ctx.workspaceId);
      const name = text(a.name, NAME_MAX).toLowerCase();
      const hits = m.items.filter((i) => i.name.toLowerCase() === name && (!isItemKind(a.type) || i.kind === a.type));
      if (!hits.length) throw new ToolError("Not on the business map. Search with business_find.");
      const one = (i: BusinessItem) => {
        const joined = linksOf(i, m.items, m.links).map((j) => {
          const out = LINKS[j.kind].from === i.kind;
          const line = out ? `${i.name} ${LINKS[j.kind].words} ${j.other.name}` : `${j.other.name} ${LINKS[j.kind].words} ${i.name}`;
          return `- ${line}${j.status === "confirmed" && j.other.status === "confirmed" && i.status === "confirmed" ? "" : " [suggested, not confirmed]"}`;
        });
        const from = i.source === "website" ? `From ${i.source_url ?? "their website"}${i.quote ? `: "${i.quote}"` : ""}` : i.source === "tia" ? "Suggested by you" : "Added by the team";
        return [`${KIND_WORD[i.kind]}: ${i.name}${state(i)}`, i.summary, ...joined, from].filter(Boolean).join("\n");
      };
      return { text: hits.map(one).join("\n\n"), data: { items: hits } };
    },
  },
  {
    name: "business_suggest",
    title: "Suggest for the business map",
    description:
      "Suggest offers, audiences, problems, proof, competitors or goals the person told you about that the map doesn't have, and how they connect. They wait in Settings › Business until the person confirms them, so say that. Suggest only what the person said or a tool showed, never a guess. Tastes and lessons go in remember.",
    inputSchema: {
      type: "object",
      properties: {
        items: {
          type: "array",
          items: { type: "object", properties: { type: { type: "string", enum: [...ITEM_KINDS] }, name: { type: "string" }, summary: { type: "string", description: "One plain sentence." } }, required: ["type", "name"] },
        },
        links: {
          type: "array",
          description: `By exact names, new or on the map. ${LINK_KINDS.map((k) => `${k}: ${LINKS[k].from} to ${LINKS[k].to}`).join("; ")}.`,
          items: { type: "object", properties: { type: { type: "string", enum: [...LINK_KINDS] }, from: { type: "string" }, to: { type: "string" } }, required: ["type", "from", "to"] },
        },
      },
      required: ["items"],
    },
    async run(ctx, a) {
      const items = rows(a.items).flatMap((r): FoundItem[] => {
        const name = text(r.name, NAME_MAX);
        return isItemKind(r.type) && name ? [{ kind: r.type, name, summary: text(r.summary, SUMMARY_MAX) }] : [];
      });
      const links = rows(a.links).flatMap((r): FoundLink[] => {
        const [from, to] = [text(r.from, NAME_MAX), text(r.to, NAME_MAX)];
        return isLinkKind(r.type) && from && to ? [{ kind: r.type, from, to }] : [];
      });
      try {
        const n = await suggestItems(ctx.sb, ctx.workspaceId, { items, links });
        if (!n) return { text: "Nothing new: the map already has these, or the person dismissed them. Links between items on the map were added as suggestions." };
        const title = items.length === 1 ? items[0]!.name : `${n} ${n === 1 ? "item" : "items"}`;
        return { text: `Added ${n} ${n === 1 ? "suggestion" : "suggestions"}. The person confirms in Settings › Business.`, data: { made: [{ verb: "Saved", kind: "Suggestion", name: title, href: HREF }] } };
      } catch (e) {
        if (e instanceof UserError) throw new ToolError(e.message);
        throw e;
      }
    },
  },
];
