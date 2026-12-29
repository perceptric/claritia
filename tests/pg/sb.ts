// The little of supabase-js that server code under test needs, on a real database, as the server's client. Dates come
// back as text, as PostgREST sends them.
import pg from "pg";

pg.types.setTypeParser(pg.types.builtins.TIMESTAMPTZ, (v: string) => v.replace(" ", "T").replace(/\+00$/, "+00:00"));
pg.types.setTypeParser(pg.types.builtins.DATE, (v: string) => v);

type Row = Record<string, unknown>;
type Answer = { data: unknown; count?: number; error: { code?: string; message: string } | null };
const name = (s: string) => `"${s}"`;
const value = (x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? JSON.stringify(x) : x);

class Query {
  private verb = "select";
  private cols = "*";
  private where: string[] = [];
  private args: unknown[] = [];
  private row: Row = {};
  private conflict = "";
  private one = "";
  private head = false;
  private readonly pool: pg.Pool;
  private readonly table: string;
  constructor(pool: pg.Pool, table: string) {
    this.pool = pool;
    this.table = table;
  }
  select(cols = "*", o?: { head?: boolean }) {
    // A joined table's columns are left out.
    const own = cols.replace(/,?\s*\w+(!inner)?\([^)]*\)/g, "").split(",").map((c) => c.trim());
    this.cols = own.map((c) => (c === "*" ? c : name(c))).join(", ");
    this.head = o?.head === true;
    return this;
  }
  private write(verb: string, row: Row) {
    this.verb = verb;
    this.row = row;
    return this;
  }
  insert(row: Row) {
    return this.write("insert", row);
  }
  update(row: Row) {
    return this.write("update", row);
  }
  delete() {
    return this.write("delete", {});
  }
  upsert(row: Row, o: { onConflict: string }) {
    this.conflict = o.onConflict;
    return this.write("insert", row);
  }
  private test(col: string, op: string, v: unknown) {
    this.args.push(v);
    this.where.push(`${name(col)} ${op.replace("?", `$${this.args.length}`)}`);
    return this;
  }
  eq(c: string, v: unknown) {
    return this.test(c, "= ?", v);
  }
  lt(c: string, v: unknown) {
    return this.test(c, "< ?", v);
  }
  is(c: string, v: null) {
    this.where.push(`${name(c)} is ${v}`);
    return this;
  }
  in(c: string, v: unknown[]) {
    return this.test(c, "= any(?)", v);
  }
  single() {
    this.one = "single";
    return this;
  }
  maybeSingle() {
    this.one = "maybe";
    return this;
  }
  private sql(): string {
    const p = (v: unknown) => `$${this.args.push(value(v))}`;
    const keys = Object.keys(this.row);
    const t = name(this.table);
    if (this.verb === "insert") {
      const again = this.conflict ? ` on conflict (${this.conflict}) do update set ${keys.map((k) => `${name(k)} = excluded.${name(k)}`).join(", ")}` : "";
      return `insert into ${t} (${keys.map(name).join(", ")}) values (${keys.map((k) => p(this.row[k])).join(", ")})${again} returning ${this.cols}`;
    }
    const where = this.where.length ? ` where ${this.where.join(" and ")}` : "";
    if (this.verb === "update") return `update ${t} set ${keys.map((k) => `${name(k)} = ${p(this.row[k])}`).join(", ")}${where} returning ${this.cols}`;
    if (this.verb === "delete") return `delete from ${t}${where} returning ${this.cols}`;
    return `select ${this.head ? "count(*)::int n" : this.cols} from ${t}${where}`;
  }
  private async run(): Promise<Answer> {
    try {
      const { rows } = await this.pool.query(this.sql(), this.args);
      if (this.head) return { data: null, count: rows[0].n, error: null };
      if (!this.one) return { data: rows, error: null };
      if (rows.length === 1 || (this.one === "maybe" && !rows.length)) return { data: rows[0] ?? null, error: null };
      return { data: null, error: { code: "PGRST116", message: "not one row" } };
    } catch (e) {
      const { code, message } = e as { code?: string; message: string };
      return { data: null, error: { code, message } };
    }
  }
  then<T>(ok: (a: Answer) => T, no?: (e: unknown) => T) {
    return this.run().then(ok, no);
  }
}

/** A stand-in for the server's Supabase client over this pool. */
export const sb = (pool: pg.Pool) => ({ from: (table: string) => new Query(pool, table) }) as never;
