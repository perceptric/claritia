// The database kit's contract (docs/campaigns-notion-plan.md N2): one set of rows shown as a table, a board, a
// timeline or a calendar, with filters, sorts and groups saved per view. Screens give columns and rows; the kit gives
// back changes, moves and opens. It holds no data of its own.
import type { ReactNode } from "react";
import type { ViewConfig, ViewKind } from "@/lib/campaigns/shape";

/** How a column's cell shows and edits its value. */
export type ColumnKind = "title" | "text" | "status" | "select" | "multi" | "person" | "date" | "dates" | "number" | "checkbox" | "link" | "custom";
export type Option = { value: string; label: string; tone?: "gray" | "brand" | "violet" | "green" | "amber" | "red" | "sky"; icon?: ReactNode };
export type Person = { id: string; label: string; tia?: boolean; photo?: string | null };

export type Column<R> = {
  key: string;
  label: string;
  kind: ColumnKind;
  /** The value used to filter, sort and group (a status key, a date "2027-01-25", a user id). */
  get: (row: R) => string | number | boolean | string[] | null;
  /** For "dates": the end of the span (the start comes from get). */
  getEnd?: (row: R) => string | null;
  /** For "dates": changes the end of the span (the start goes through set). */
  setEnd?: (row: R, value: string | null) => void;
  options?: Option[];
  people?: Person[];
  /** Read-only when missing. */
  set?: (row: R, value: string | number | boolean | string[] | null) => void;
  /** For "custom", or to change how a read-only cell looks. */
  render?: (row: R) => ReactNode;
  width?: number;
  /** For "title": a control before the name, outside the button that opens the row. */
  lead?: (row: R) => ReactNode;
  icon?: ReactNode;
  /** Shown in the toolbar's filter and sort menus. Default true. */
  filterable?: boolean;
};

export type DbProps<R extends { id: string }> = {
  rows: R[];
  columns: Column<R>[];
  kind: ViewKind;
  config: ViewConfig;
  onConfig: (next: ViewConfig) => void;
  /** Opens a row in its peek or page. */
  onOpen: (row: R) => void;
  /** A drag: the row lands before `before` (null = at the end) in group `group` (the group column's value, or null). */
  onMove?: (row: R, to: { before: string | null; group: string | null }) => void;
  /** New row, optionally in a group, from the board column's + or the table's last line. */
  onAdd?: (title: string, group: string | null) => void;
  /** For the timeline and calendar: which column holds the dates. */
  dateKey?: string;
  /** The rest of a row's actions, shown in its ⋯ menu. */
  rowMenu?: (row: R) => { label: string; danger?: boolean; onClick: () => void }[];
  /** Words for an empty view. */
  empty?: string;
  /** Who "me" is, for filters like Assignee is me. */
  me?: string;
  /** More buttons at the end of the toolbar (the screen's New). */
  actions?: ReactNode;
};
