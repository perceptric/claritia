import { invalidate } from "../ui";

/** A form was made: the lists that count or show it read again. */
export function formsChanged(ws: string) {
  invalidate(`forms:${ws}:home`);
  invalidate(`form_names:${ws}`);
  invalidate("app_counts");
  invalidate(`workflows:${ws}`);
}
