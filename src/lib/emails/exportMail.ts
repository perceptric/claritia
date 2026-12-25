// The email with the link to a finished audience export (readerExport.ts).

import type { MailParts } from "../forms/notify.ts";
import { fileCard, note, plural, systemMail } from "../mail/kit.ts";

export function exportEmail(i: { what: string; workspace: string; rows: number; link: string }, days: number): MailParts {
  const count = plural(i.rows, "row");
  return systemMail({
    subject: `Your export of ${i.what} is ready`,
    preheader: `${count} from ${i.workspace}, ready to download.`,
    kicker: "Export ready",
    title: "Your people, in one tidy file",
    sub: `Everyone in ${i.what}, with every field you keep about them. It opens in Excel, Google Sheets or anything else that reads a CSV.`,
    panel: "mint",
    visual: fileCard(`${i.what}.csv`, `${count} from ${i.workspace}`),
    body: "",
    button: { label: "Download the CSV", url: i.link },
    after: note(`The link works for ${days} days. The file holds personal details, so keep it somewhere safe.`),
    text: [`${count} from ${i.workspace}.`, `The link works for ${days} days. The file holds personal details, so keep it somewhere safe.`],
    foot: "You're receiving this email because you asked for this export on Claritia.",
  });
}
