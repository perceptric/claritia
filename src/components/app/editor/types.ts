// The editor's contract (docs/campaigns-notion-plan.md N4): a Notion-like page editor on Tiptap for a campaign's
// brief, its docs and a task's description. It keeps no data: it takes the saved JSON and hands back changes.
import type { DocJson, ItemKind, TaskStatus } from "@/lib/campaigns/shape";

export type EditorPerson = { id: string; label: string; tia?: boolean; photo?: string | null };
/** Things the `/` menu can drop in as cards: a piece of the campaign or one of its tasks. */
export type EditorCards = {
  pieces: { id: string; title: string; kind: ItemKind }[];
  tasks: { id: string; text: string; status: TaskStatus }[];
};
export type DocEditorProps = {
  /** The saved document; null starts empty. Changing `docKey` loads a new one. */
  value: DocJson | null;
  docKey: string;
  /** Called 600ms after typing stops, and on blur, with the JSON, its plain text (for search and Tia) and the copy it was typed over. */
  onSave: (doc: DocJson, text: string, base: DocJson | null) => void | Promise<void>;
  /** Show a newer `value` of the same page as it comes, unless something typed here is still to be saved. */
  follow?: boolean;
  /** People for `@`: teammates and Tia. A mention of Tia asks her to act on that line. */
  people: EditorPerson[];
  placeholder?: string;
  cards?: EditorCards;
  /** A click on a piece or task card. */
  onOpenCard?: (kind: "piece" | "task", id: string) => void;
  /** `/task` makes a real task from the line's text and returns its id for the card. */
  onMakeTask?: (text: string) => Promise<string | null>;
  readOnly?: boolean;
  /** Smaller type and no top padding, for a task's description in its peek. */
  compact?: boolean;
};
