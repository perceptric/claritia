// form_sort: fills the pick-one fields a form's text question names, from what the visitor wrote
// (docs/form-fields.md). The answer is already saved; if this fails for good, the fields stay blank.

import type pg from "pg";
import { maskText, keepListed, sortHash, type Picks, type SortField, type Sorter } from "../../src/lib/forms/sort.ts";
import { questionsOf, type FormField } from "../../src/lib/forms/forms.ts";
import { JobError, type Handler } from "../../src/lib/jobs.ts";
import { optionsOf, type CustomField } from "../../src/lib/records/fields.ts";

export const formSort =
  (pool: pg.Pool, sorter: Sorter): Handler =>
  async (job) => {
    const id = String(job.payload.submission_id ?? "");
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new JobError("form_sort needs a submission", { retry: false });
    const row = (
      await pool.query(
        `select s.workspace_id, s.answers, f.fields from form_submissions s join forms f on f.id = s.form_id
         join contacts c on c.id = s.contact_id and c.deleted_at is null where s.id = $1`,
        [id],
      )
    ).rows[0] as { workspace_id: string; answers: { key: string; value: string }[]; fields: FormField[] } | undefined;
    if (!row) return; // the form or the contact is gone
    const custom = (await pool.query(`select key, label, type, options from fields where workspace_id = $1 and object = 'contact'`, [row.workspace_id])).rows as CustomField[];

    const picks: Picks = {};
    for (const q of questionsOf(row.fields, custom)) {
      const text = maskText(row.answers.find((a) => a.key === q.key)?.value ?? "").trim();
      // A field the visitor answered themselves isn't guessed.
      const fields: SortField[] = q.sort
        .filter((k) => !row.answers.some((a) => a.key === `f.${k}`))
        .map((k) => custom.find((f) => f.key === k)!)
        .map((f) => ({ key: f.key, label: f.label, options: optionsOf(f) }));
      if (!text || !fields.length) continue;
      const hash = sortHash(text, fields);
      let found = (await pool.query(`select picks from form_sort_cache where workspace_id = $1 and hash = $2`, [row.workspace_id, hash])).rows[0]?.picks as Picks | undefined;
      if (!found) {
        found = keepListed(await sorter(text, fields), fields);
        await pool.query(`insert into form_sort_cache (workspace_id, hash, picks) values ($1, $2, $3) on conflict do nothing`, [row.workspace_id, hash, JSON.stringify(found)]);
      }
      Object.assign(picks, found);
    }
    if (Object.keys(picks).length) await pool.query(`select form_sorted($1, $2)`, [id, JSON.stringify(picks)]);
  };
