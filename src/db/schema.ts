// Schema of one version's database and the difference between two (SchemaInfo / SchemaChange in
// src/backend/types.ts). Own queries to pg_catalog: the embedded-postgres package ships no pg_dump,
// and the user's schema must stay untouched, so everything here is read-only.
//
// What is compared: tables, columns (type, nullability, default,
// identity, generation), indexes, constraints (CHECK, FOREIGN KEY, UNIQUE, PRIMARY KEY, EXCLUDE —
// by definition), enum values, views and materialized views (by definition), sequences not owned
// by a column (by definition); triggers, functions and procedures, row level security policies and
// whether row level security is on — by name only. Not compared: grants and owners, comments,
// extensions, domains and composite types, rules, partition bounds, a trigger's or a function's
// body, a policy's expression, objects that belong to an extension.
import pgClient from "pg";
import type { SchemaChange, SchemaInfo, SchemaObject } from "../backend/types.js";
import { OWN_QUERY_MARKER } from "./counters.js";

// User tables (ordinary and partitioned) outside the system schemas; "public" is the bare name.
const TABLE_NAME = `CASE WHEN n.nspname = 'public' THEN c.relname ELSE n.nspname || '.' || c.relname END`;
const USER_TABLE = `c.relkind IN ('r', 'p') AND n.nspname <> 'information_schema'
  AND n.nspname NOT LIKE 'pg\\_%'`;

const COLUMNS_SQL = `${OWN_QUERY_MARKER} SELECT ${TABLE_NAME} AS tbl, a.attname AS col,
  pg_catalog.format_type(a.atttypid, a.atttypmod) AS type, a.attnotnull AS not_null,
  a.attidentity AS identity, a.attgenerated AS generated,
  pg_catalog.pg_get_expr(d.adbin, d.adrelid) AS expr
FROM pg_catalog.pg_attribute a
JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
WHERE ${USER_TABLE} AND a.attnum > 0 AND NOT a.attisdropped
ORDER BY a.attnum`;

const TABLES_SQL = `${OWN_QUERY_MARKER} SELECT ${TABLE_NAME} AS tbl, c.relrowsecurity AS rls
FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE ${USER_TABLE}`;

const INDEXES_SQL = `${OWN_QUERY_MARKER} SELECT ${TABLE_NAME} AS tbl, ic.relname AS name,
  pg_catalog.pg_get_indexdef(i.indexrelid) AS def
FROM pg_catalog.pg_index i
JOIN pg_catalog.pg_class c ON c.oid = i.indrelid
JOIN pg_catalog.pg_class ic ON ic.oid = i.indexrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE ${USER_TABLE}
  AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint k WHERE k.conindid = i.indexrelid
    AND k.conrelid = i.indrelid AND k.contype IN ('p', 'u', 'x'))`;

// A user schema; an object an extension brought along is the extension's, not the app's.
const USER_NS = `n.nspname <> 'information_schema' AND n.nspname NOT LIKE 'pg\\_%'`;
const NOT_EXTENSION = (oid: string) =>
  `NOT EXISTS (SELECT 1 FROM pg_catalog.pg_depend x WHERE x.objid = ${oid} AND x.deptype = 'e')`;
const NAME = (name: string) =>
  `CASE WHEN n.nspname = 'public' THEN ${name} ELSE n.nspname || '.' || ${name} END`;

const CONSTRAINTS_SQL = `${OWN_QUERY_MARKER} SELECT ${TABLE_NAME} AS tbl, k.conname AS name,
  pg_catalog.pg_get_constraintdef(k.oid, true) AS def
FROM pg_catalog.pg_constraint k
JOIN pg_catalog.pg_class c ON c.oid = k.conrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE ${USER_TABLE} AND k.contype IN ('c', 'f', 'u', 'p', 'x')`;

const TRIGGERS_SQL = `${OWN_QUERY_MARKER} SELECT ${TABLE_NAME} AS tbl, t.tgname AS name
FROM pg_catalog.pg_trigger t
JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE ${USER_TABLE} AND NOT t.tgisinternal`;

const POLICIES_SQL = `${OWN_QUERY_MARKER} SELECT ${TABLE_NAME} AS tbl, p.polname AS name
FROM pg_catalog.pg_policy p
JOIN pg_catalog.pg_class c ON c.oid = p.polrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE ${USER_TABLE}`;

const ENUMS_SQL = `${OWN_QUERY_MARKER} SELECT ${NAME("t.typname")} AS name,
  string_agg(quote_literal(e.enumlabel), ', ' ORDER BY e.enumsortorder) AS def
FROM pg_catalog.pg_type t
JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
JOIN pg_catalog.pg_enum e ON e.enumtypid = t.oid
WHERE ${USER_NS} AND ${NOT_EXTENSION("t.oid")}
GROUP BY n.nspname, t.typname`;

const VIEWS_SQL = `${OWN_QUERY_MARKER} SELECT ${NAME("c.relname")} AS name,
  CASE WHEN c.relkind = 'm' THEN 'materialized: ' ELSE '' END
    || pg_catalog.pg_get_viewdef(c.oid, true) AS def
FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind IN ('v', 'm') AND ${USER_NS} AND ${NOT_EXTENSION("c.oid")}`;

// A sequence owned by a column (serial, identity) is the column's: its change shows there.
const SEQUENCES_SQL = `${OWN_QUERY_MARKER} SELECT ${NAME("c.relname")} AS name,
  pg_catalog.format_type(s.seqtypid, NULL) || ' start ' || s.seqstart || ' increment '
    || s.seqincrement || ' min ' || s.seqmin || ' max ' || s.seqmax
    || CASE WHEN s.seqcycle THEN ' cycle' ELSE '' END AS def
FROM pg_catalog.pg_sequence s
JOIN pg_catalog.pg_class c ON c.oid = s.seqrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE ${USER_NS} AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_depend x
  WHERE x.objid = c.oid AND x.deptype IN ('a', 'i', 'e'))`;

// By argument types: a renamed parameter is the same function.
const FUNCTIONS_SQL = `${OWN_QUERY_MARKER} SELECT
  ${NAME("p.proname")} || '(' || pg_catalog.oidvectortypes(p.proargtypes) || ')' AS name
FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE p.prokind IN ('f', 'p') AND ${USER_NS} AND ${NOT_EXTENSION("p.oid")}`;

/** "text not null default ''" — the type, then nullability, identity/generation and default. */
function columnDefinition(r: {
  type: string;
  not_null: boolean;
  identity: string;
  generated: string;
  expr: string | null;
}): string {
  let def = r.type;
  if (r.not_null) def += " not null";
  if (r.identity === "a") def += " generated always as identity";
  else if (r.identity === "d") def += " generated by default as identity";
  else if (r.generated === "s") def += ` generated always as (${r.expr}) stored`;
  else if (r.expr !== null) def += ` default ${r.expr}`;
  return def;
}

/** `CREATE UNIQUE INDEX "Task_pkey" ON public."Task" ...` → `CREATE UNIQUE INDEX ON public."Task" ...` */
function withoutIndexName(indexdef: string): string {
  return indexdef.replace(/^(CREATE (?:UNIQUE )?INDEX )(?:"(?:[^"]|"")*"|\S+) /, "$1");
}

/** The schema of the user schemas of the database behind `url` (see the list at the top). */
export async function readSchema(url: string): Promise<SchemaInfo> {
  const client = new pgClient.Client({ connectionString: url, connectionTimeoutMillis: 5_000 });
  client.on("error", () => undefined);
  await client.connect();
  try {
    const rows = async <R extends pgClient.QueryResultRow>(sql: string) =>
      (await client.query<R>(sql)).rows;
    const tables: SchemaInfo["tables"] = {};
    for (const r of await rows<{ tbl: string; rls: boolean }>(TABLES_SQL)) {
      tables[r.tbl] = {
        columns: {},
        indexes: {},
        constraints: {},
        triggers: [],
        policies: [],
        rls: r.rls,
      };
    }
    const columns = await rows<{
      tbl: string;
      col: string;
      type: string;
      not_null: boolean;
      identity: string;
      generated: string;
      expr: string | null;
    }>(COLUMNS_SQL);
    for (const r of columns) {
      const table = tables[r.tbl];
      if (table) table.columns[r.col] = columnDefinition(r);
    }
    type Named = { tbl: string; name: string; def: string };
    for (const r of await rows<Named>(INDEXES_SQL)) {
      const table = tables[r.tbl];
      if (table) table.indexes[r.name] = withoutIndexName(r.def);
    }
    for (const r of await rows<Named>(CONSTRAINTS_SQL)) {
      const table = tables[r.tbl];
      if (table?.constraints) table.constraints[r.name] = r.def;
    }
    for (const r of await rows<Named>(TRIGGERS_SQL)) tables[r.tbl]?.triggers?.push(r.name);
    for (const r of await rows<Named>(POLICIES_SQL)) tables[r.tbl]?.policies?.push(r.name);
    const byName = async (sql: string) =>
      Object.fromEntries(
        (await rows<{ name: string; def: string }>(sql)).map((r) => [r.name, r.def]),
      );
    return {
      tables,
      enums: await byName(ENUMS_SQL),
      views: await byName(VIEWS_SQL),
      sequences: await byName(SEQUENCES_SQL),
      functions: (await rows<{ name: string }>(FUNCTIONS_SQL)).map((r) => r.name),
    };
  } finally {
    await client.end().catch(() => undefined);
  }
}

const byName = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Union of both key sets, sorted. */
function names(a: object, b: object): string[] {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].sort(byName);
}

/** Names whose presence alone is compared, as a map with no definitions. */
const present = (list: string[] | undefined): Record<string, string> =>
  Object.fromEntries((list ?? []).map((n) => [n, ""]));

/**
 * Changes from base to branch, one per object added, removed or changed. A table added or removed
 * counts once: its columns, indexes, constraints, triggers and policies are not listed separately.
 * Order: by table name — per table the table itself, then columns, indexes, constraints, triggers,
 * policies, row level security; then enums, views, sequences, functions, each by name. A renamed
 * object is a removal plus an addition — except a column in the one unambiguous case
 * (`diffColumns`).
 */
export function diffSchema(base: SchemaInfo, branch: SchemaInfo): SchemaChange[] {
  const changes: SchemaChange[] = [];
  for (const name of names(base.tables, branch.tables)) {
    const before = base.tables[name];
    const after = branch.tables[name];
    if (!before || !after) {
      changes.push({ object: name, what: "table", change: after ? "added" : "removed" });
      continue;
    }
    const of = (key: string) => `${name}.${key}`;
    changes.push(
      ...diffColumns(before.columns, after.columns, of),
      ...diffMap(before.indexes, after.indexes, "index", (index) => index),
      ...diffMap(before.constraints ?? {}, after.constraints ?? {}, "constraint", of),
      ...diffMap(present(before.triggers), present(after.triggers), "trigger", of),
      ...diffMap(present(before.policies), present(after.policies), "policy", of),
    );
    if (Boolean(before.rls) !== Boolean(after.rls)) {
      changes.push({ object: name, what: "rls", change: after.rls ? "added" : "removed" });
    }
  }
  const same = (key: string) => key;
  changes.push(
    ...diffMap(base.enums ?? {}, branch.enums ?? {}, "enum", same),
    ...diffMap(base.views ?? {}, branch.views ?? {}, "view", same),
    ...diffMap(base.sequences ?? {}, branch.sequences ?? {}, "sequence", same),
    ...diffMap(present(base.functions), present(branch.functions), "function", same),
  );
  return changes;
}

/**
 * Column changes of one table. A rename (a column gone and a column new) is told as one item only
 * when nothing else could be meant: the table lost exactly one column and gained exactly one, both
 * have the same definition (type, nullability, identity/generation, default) and both stand at the
 * same place in the column order. Anything else stays a removal plus an addition ). The order is the database's `attnum` order (`COLUMNS_SQL`).
 */
function diffColumns(
  before: Record<string, string>,
  after: Record<string, string>,
  object: (key: string) => string,
): SchemaChange[] {
  const changes = diffMap(before, after, "column", object);
  const gone = Object.keys(before).filter((key) => !(key in after));
  const fresh = Object.keys(after).filter((key) => !(key in before));
  const [from, to] = [gone[0], fresh[0]];
  if (gone.length !== 1 || fresh.length !== 1 || from === undefined || to === undefined)
    return changes;
  const definition = after[to];
  if (before[from] !== definition) return changes;
  if (Object.keys(before).indexOf(from) !== Object.keys(after).indexOf(to)) return changes;
  const renamed: SchemaChange = {
    object: object(to),
    what: "column",
    change: "renamed",
    from: object(from),
    ...(definition ? { after: definition } : {}),
  };
  return changes
    .filter((c) => c.object !== object(from))
    .map((c) => (c.object === object(to) ? renamed : c));
}

/** A definition "" is presence only: added and removed carry no text, there is no «changed». */
function diffMap(
  before: Record<string, string>,
  after: Record<string, string>,
  what: SchemaObject,
  object: (key: string) => string,
): SchemaChange[] {
  const changes: SchemaChange[] = [];
  for (const key of names(before, after)) {
    const b = before[key];
    const a = after[key];
    if (b === a) continue;
    const o = object(key);
    if (b === undefined)
      changes.push({ object: o, what, change: "added", ...(a ? { after: a } : {}) });
    else if (a === undefined)
      changes.push({ object: o, what, change: "removed", ...(b ? { before: b } : {}) });
    else changes.push({ object: o, what, change: "changed", before: b, after: a });
  }
  return changes;
}
