// Where a big contact file's parts live in the private imports bucket (supabase/migrations/196_contact_files.sql),
// and how big they are. Shared by the import screen, which uploads them, and the contacts_import job, which reads them.

/** Each part is 8 MB: well under the storage service's limit for one object. */
export const PART_BYTES = 8 * 1024 * 1024;
/** The biggest file: 250 MB, which contact_file_start also checks. */
export const MAX_FILE_BYTES = 250 * 1024 * 1024;
const PART_DIGITS = 4;

export const partPath = (ws: string, id: string, n: number) => `${ws}/${id}/part-${String(n).padStart(PART_DIGITS, "0")}`;
export const partCount = (size: number) => Math.max(1, Math.ceil(size / PART_BYTES));
