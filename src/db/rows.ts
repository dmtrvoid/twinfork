// The rows a scenario puts into a version's database (its `data` step): the case that shows a change the seed's data does not
// — a sum that falls on half a cent, a name of two hundred letters. Rows and no SQL: a scenario comes with the branch, and what
// it may do is add. Rule 3 of the common header: only the version's own server is ever touched (`inOwnDatabase`). The rows stay,
// as a row added through a form of the app does; a point of the databases takes them back (points.ts).
import { quoteIdent as ident, inOwnDatabase } from "./postgres.js";
import type { PgInstance } from "./types.js";

/** A row as the scenario writes it: its columns by name; one left out takes the column's default. */
export type Row = Record<string, unknown>;

/**
 * Put `rows` into `table` (`schema.table` too) of the version's database, all of them or none. A row that is there already — with
 * every value written alike — is not put twice: a scenario is played again and again. Says how many were new.
 */
export async function putRows(
  inst: PgInstance,
  table: string,
  rows: readonly Row[],
): Promise<number> {
  const name = table.split(".").map(ident).join(".");
  return inOwnDatabase(inst, async (client) => {
    let put = 0;
    await client.query("BEGIN");
    try {
      for (const row of rows) {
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
