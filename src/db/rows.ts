// The rows a scenario puts into a version's database (its `data` step): the case that shows a change the seed's data does not
// — a sum that falls on half a cent, a name of two hundred letters. Rows and no SQL: a scenario comes with the branch, and what
// it may do is add. Rule 3 of the common header: only the version's own server is ever touched (`inOwnDatabase`). The rows stay,
// as a row added through a form of the app does; a point of the databases takes them back (points.ts).
import type { Client } from "pg";
import { quoteIdent as ident, inOwnDatabase } from "./postgres.js";
import type { PgInstance } from "./types.js";

/** A row as the scenario writes it: its columns by name; one left out takes the column's default. */
export type Row = Record<string, unknown>;

/** The table's columns as this version has them; null — it has no such table. */
async function columnsOf(client: Client, name: string): Promise<Set<string> | null> {
  const { rows } = await client.query<{ columns: string[] | null }>(
    `SELECT array_agg(attname::text) AS columns FROM pg_catalog.pg_attribute
      WHERE attrelid = to_regclass($1) AND attnum > 0 AND NOT attisdropped`,
    [name],
  );
  const columns = rows[0]?.columns;
  return columns ? new Set(columns) : null;
}

/**
 * The rows as this version can take them. The scenario writes them once for both, and the branch's change may be the schema
 * itself: a column, or the whole table, that only the `other` version has is the difference to show, and is left out here.
 * What neither has is a slip of the scenario: it stays, for Postgres to refuse.
 */
async function fitting(
  client: Client,
  name: string,
  rows: readonly Row[],
  other: PgInstance,
): Promise<readonly Row[]> {
  const own = await columnsOf(client, name);
  const lacks = (c: string) => !own?.has(c);
  if (!rows.some((row) => Object.keys(row).some(lacks))) return rows;
  // The other version's database does not answer: nobody knows whose column it is, and Postgres refuses it here.
  const theirs = await inOwnDatabase(other, (c) => columnsOf(c, name)).catch(() => null);
  if (!theirs) return rows;
  if (!own) return [];
  return rows
    .map((row) =>
      Object.fromEntries(Object.entries(row).filter(([c]) => !(lacks(c) && theirs.has(c)))),
    )
    .filter((row) => Object.keys(row).length > 0);
}

/**
 * Put `rows` into `table` (`schema.table` too) of the version's database, all of them or none. A row that is there already — with
 * every value written alike — is not put twice: a scenario is played again and again. Says how many were new. `other` — the pair's
 * other version, asked what is its own alone (`fitting`).
 */
export async function putRows(
  inst: PgInstance,
  table: string,
  rows: readonly Row[],
  other: PgInstance,
): Promise<number> {
  const name = table.split(".").map(ident).join(".");
  return inOwnDatabase(inst, async (client) => {
    const mine = await fitting(client, name, rows, other);
    let put = 0;
    await client.query("BEGIN");
    try {
      for (const row of mine) {
        const columns = Object.keys(row).map(ident);
        const said = columns.map((c) => `r.${c}`).join(", ");
        const alike = columns
          .map((c) => `to_jsonb(t.${c}) IS NOT DISTINCT FROM to_jsonb(r.${c})`)
          .join(" AND ");
        const { rowCount } = await client.query(
          `INSERT INTO ${name} (${columns.join(", ")})
           SELECT ${said} FROM jsonb_populate_record(NULL::${name}, $1::jsonb) r
            WHERE NOT EXISTS (SELECT 1 FROM ${name} t WHERE ${alike})`,
          [JSON.stringify(row)],
        );
        put += rowCount ?? 0;
      }
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw e;
    }
    return put;
  });
}
