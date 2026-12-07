// Points of a version's database: a copy of the app's database kept
// inside the version's own Postgres, made and put back with `CREATE DATABASE … TEMPLATE …`. Chosen
// by a measurement against a copy of the stopped cluster's folder: the
// template copies one database, not the cluster, and Postgres keeps running.
//
// A template copy needs no other session on the database it copies from: the caller stops the
// version's services first, and whatever is still connected (a seed's leftover, a schema read) is
// cut off here. The points live and die with the cluster: removing the pair removes them.
//
// Rule 3 of the common header: only the version's own server is ever touched. Each call asks the
// server it reached for its data folder and refuses one that is not the version's (`dataDir`) — a
// port taken over by the person's own Postgres must never see a DROP DATABASE.
import type pgClient from "pg";
import { quoteIdent as ident, inOwnMaintenance } from "./postgres.js";
import type { PgInstance } from "./types.js";

/** The database that holds point `id` in a version's server. */
export const pointDatabase = (id: string) => `twinfork_point_${id}`;
/** The copy being made, renamed into place once it is whole: a failed copy leaves the old one. */
const MAKING = "twinfork_point_making";

const ID = /^[a-z0-9_]{1,40}$/;

/** Cut off every other session of `database`: a template copy refuses a database in use. */
async function disconnect(client: pgClient.Client, database: string) {
  await client.query(
    "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()",
    [database],
  );
}

async function exists(client: pgClient.Client, database: string): Promise<boolean> {
  const { rowCount } = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [
    database,
  ]);
  return (rowCount ?? 0) > 0;
}

/**
 * Settings whose value is a list of names, each quoted as an identifier where it needs it
 * (GUC_LIST_QUOTE): set back as one literal per name, as pg_dump does — the list as a single
 * literal would be one name.
 */
const LIST_SETTINGS = new Set([
  "search_path",
  "temp_tablespaces",
  "local_preload_libraries",
  "session_preload_libraries",
]);

/** One name of a stored list: quoted (`""` inside is `"`) or bare, up to the next comma. */
const LIST_ITEM = /\s*(?:"((?:[^"]|"")*)"|([^,]*?))\s*(?:,|$)/y;

/** The names of a stored list value: `app, "My Schema", public` → app · My Schema · public. */
export function listItems(value: string): string[] {
  const items: string[] = [];
  for (let at = 0; at < value.length; at = LIST_ITEM.lastIndex) {
    LIST_ITEM.lastIndex = at;
    const m = LIST_ITEM.exec(value);
    if (!m) break;
    items.push(m[1] !== undefined ? m[1].replace(/""/g, '"') : (m[2] ?? ""));
  }
  return items;
}

/** `name=value` as `pg_db_role_setting` keeps it, as the tail of `ALTER … SET`. */
export function setClause(entry: string, literal: (text: string) => string): string {
  const eq = entry.indexOf("=");
  const name = entry.slice(0, eq);
  const value = entry.slice(eq + 1);
  const values = LIST_SETTINGS.has(name.toLowerCase()) ? listItems(value) : [value];
  return `${ident(name)} TO ${(values.length ? values : [""]).map(literal).join(", ")}`;
}

/**
 * What `CREATE DATABASE … TEMPLATE` does not copy («database-level settings are not carried
 * over»): the settings of the database itself — for every role, and for one role in it — and its
 * comment. `from`'s are set on `to`, a database just made.
 */
async function copyOwnSettings(client: pgClient.Client, from: string, to: string) {
  const { rows } = await client.query<{ role: string | null; config: string[] }>(
    `SELECT r.rolname AS role, s.setconfig AS config
       FROM pg_db_role_setting s
       JOIN pg_database d ON d.oid = s.setdatabase
       LEFT JOIN pg_roles r ON r.oid = s.setrole
      WHERE d.datname = $1`,
    [from],
  );
  const literal = (text: string) => client.escapeLiteral(text);
  for (const { role, config } of rows) {
    const target = role === null ? "" : `ROLE ${ident(role)} IN `;
    for (const entry of config) {
      await client.query(`ALTER ${target}DATABASE ${ident(to)} SET ${setClause(entry, literal)}`);
    }
  }
  const { rows: said } = await client.query<{ text: string | null }>(
    "SELECT shobj_description(oid, 'pg_database') AS text FROM pg_database WHERE datname = $1",
    [from],
  );
  const text = said[0]?.text;
  if (text != null) await client.query(`COMMENT ON DATABASE ${ident(to)} IS ${literal(text)}`);
}

/**
 * A copy of `from` named `to`, its own settings too: `to` is replaced only once the copy is whole. `making` — the name of the
 * copy on its way: each user of copies has its own, so a point saved while the tests of base copy their database (the same
 * server) does not drop the other's half-made copy.
 */
async function copyInto(client: pgClient.Client, from: string, to: string, making = MAKING) {
  await client.query(`DROP DATABASE IF EXISTS ${ident(making)}`);
  await disconnect(client, from);
  await client.query(`CREATE DATABASE ${ident(making)} TEMPLATE ${ident(from)} STRATEGY FILE_COPY`);
  await copyOwnSettings(client, from, making);
  await client.query(`DROP DATABASE IF EXISTS ${ident(to)} WITH (FORCE)`);
  await client.query(`ALTER DATABASE ${ident(making)} RENAME TO ${ident(to)}`);
}

/** `from` copied as `to` in the version's own server (rule 3), through `making` (`copyInto`). */
export async function copyDatabase(
  inst: PgInstance,
  from: string,
  to: string,
  making: string,
): Promise<void> {
  await inOwnMaintenance(inst, (client) => copyInto(client, from, to, making));
}

function checkId(id: string) {
  if (!ID.test(id)) throw new Error(`bad point id “${id}”`);
}

/** Save the app's database of the version as point `id` (an older point of that id is replaced). */
export async function savePoint(inst: PgInstance, id: string): Promise<void> {
  checkId(id);
  await inOwnMaintenance(inst, (client) => copyInto(client, inst.database, pointDatabase(id)));
}

/** Put point `id` back as the app's database of the version; the point stays for the next time. */
export async function restorePoint(inst: PgInstance, id: string): Promise<void> {
  checkId(id);
  await inOwnMaintenance(inst, async (client) => {
    if (!(await exists(client, pointDatabase(id)))) {
      throw new Error(`this version's Postgres has no point “${id}”`);
    }
    await copyInto(client, pointDatabase(id), inst.database);
  });
}
