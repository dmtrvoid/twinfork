// The database tests of base run on: a fresh one in the branch version's own
// Postgres, made empty here and filled by the project's own migrate and seed in the copy of the branch. Fresh for every run
// of a file: the first run of a code made empty, migrated and seeded, then kept as a template; the next runs on that code
// take a copy of the template (`CREATE DATABASE … TEMPLATE`, ~100 ms) instead of migrate and seed again.
// It lives and dies with the cluster. Rule 3: only the version's own server is ever touched (`inOwnMaintenance`).
import { dbPart } from "../envvars.js";
import { formatConninfo, formatPgUrl, parseConninfo, parsePgUrl, portsOf } from "../text/pg-url.js";
import { copyDatabase } from "./points.js";
import { quoteIdent as ident, inOwnMaintenance } from "./postgres.js";
import type { PgInstance } from "./types.js";

/** The database of the copy's runs; one per pair (the cluster is the pair's side). */
export const TESTS_DATABASE = "twinfork_basetests";
/** The tests' database as migrate and seed left it on the copy's code now. */
export const TESTS_TEMPLATE = "twinfork_basetests_template";
const MAKING = "twinfork_basetests_making";

/** Keep the tests' database, just migrated and seeded, as the template of the next runs on the same code. */
export const keepTestsTemplate = (inst: PgInstance): Promise<void> =>
  copyDatabase(inst, TESTS_DATABASE, TESTS_TEMPLATE, MAKING);

/** The tests' database made again as a copy of the template: what migrate and seed left, nothing a run wrote since. */
export const testsDatabaseFromTemplate = (inst: PgInstance): Promise<void> =>
  copyDatabase(inst, TESTS_TEMPLATE, TESTS_DATABASE, MAKING);

/** An empty database of that name: an earlier one is dropped, its sessions cut off. */
export async function remakeTestsDatabase(inst: PgInstance): Promise<void> {
  await inOwnMaintenance(inst, async (client) => {
    await client.query(`DROP DATABASE IF EXISTS ${ident(TESTS_DATABASE)} WITH (FORCE)`);
    await client.query(`CREATE DATABASE ${ident(TESTS_DATABASE)}`);
  });
}

/** The URL of the project's with the tests' database instead of its own: the same server, user and password. */
export function testsDatabaseUrl(instanceUrl: string): string {
  const u = new URL(instanceUrl);
  u.pathname = `/${TESTS_DATABASE}`;
  return u.toString();
}

/**
 * Every address in `env` that leads to the version's server (`ours`, the port the addresses were pinned to) names the tests'
 * database, not the working one: `DIRECT_URL`, `SHADOW_DATABASE_URL`, a libpq string, `PGDATABASE`, the `DB_NAME` of a split
 * address. The project's own `database.env` is made so by `testsDatabaseUrl`; the others are the same database under other
 * names, and a migrate or a test through one of them would work in the branch's working database. Mutates `env`.
 */
export function repointToTestsDatabase(env: Record<string, string>, ours: number): void {
  const splitPrefixes = new Set<string>();
  for (const [k, v] of Object.entries(env)) {
    if (!v) continue;
    const url = parsePgUrl(v);
    if (url) {
      if (portsOf(v).includes(ours)) env[k] = formatPgUrl({ ...url, path: `/${TESTS_DATABASE}` });
      continue;
    }
    const pairs = parseConninfo(v);
    if (pairs?.some((p) => p.key === "port" && Number(p.value) === ours)) {
      const rest = pairs.filter((p) => p.key !== "dbname");
      env[k] = formatConninfo([...rest, { key: "dbname", value: TESTS_DATABASE }]);
      continue;
    }
    const part = dbPart(k);
    if (part?.part === "port" && Number(v) === ours) splitPrefixes.add(part.prefix);
  }
  if (Number(env.PGPORT) === ours) env.PGDATABASE = TESTS_DATABASE;
  for (const prefix of splitPrefixes)
    for (const name of ["NAME", "DATABASE", "DB"]) {
      if (env[`${prefix}${name}`] !== undefined) env[`${prefix}${name}`] = TESTS_DATABASE;
    }
}
