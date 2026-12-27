// Cumulative database counters of one version's Postgres, read at every busy/idle transition of
// the app's requests (see src/backend/types.ts, DbCounters). One long-lived connection to the
// maintenance database `postgres`: pg_stat_statements lives there (never in the app's database,
// whose schema stays the project's) and lists the statements of every database.
//  - calls: sum of pg_stat_statements.calls of the app's database, less the driver's pings
//  - rows: pg_stat_statements.rows of its INSERT/UPDATE/DELETE/MERGE statements, summed per target
//    table taken from the statement text — and per table and kind of
//    statement, which the text says too. Not pg_stat_user_tables: the app's backend flushes those
//    up to 10 s late, pg_stat_statements is exact as soon as the statement ends.
//    Blind spots: rows written by triggers and by FK cascades (internal statements, not tracked at
//    track=top), rows written by functions, a bare name is assumed to live in `public`, and a
//    writable CTE under a SELECT is not attributed.
//  - reads: pg_stat_statements.calls of its statements summed
//    per table named after FROM / JOIN in the text — which tables one request reads, when it runs alone.
// Our own queries are not counted: they carry a marker comment and only touch pg_stat_* /
// pg_catalog, and the queries below additionally filter on both.
import pgClient from "pg";
import type { DbCounters, WriteOp } from "../backend/types.js";
import { DRIVER_PING } from "../text/rules.js";

/** Marks every statement of ours so it can be told apart in pg_stat_statements. */
export const OWN_QUERY_MARKER = "/*twinfork-internal*/";

// Statements that read the catalogs or statistics are ours (or the app's own introspection,
// which says nothing about what an action did). Case-insensitive POSIX regex for `!~*`.
const OWN_STATEMENTS = `pg_stat_|pg_catalog|information_schema|${OWN_QUERY_MARKER.replace(/[*/]/g, "\\$&")}`;

const CALLS_SQL = `${OWN_QUERY_MARKER} SELECT coalesce(sum(s.calls), 0)::float8 AS calls,
    (SELECT extract(epoch FROM stats_reset) * 1000 FROM pg_stat_statements_info)::float8 AS since
  FROM pg_stat_statements s JOIN pg_database d ON d.oid = s.dbid
  WHERE d.datname = $1 AND s.query !~* $2 AND s.query !~* $3`;

// Candidates for the writes; writtenTable() decides what is really one. What wrote WAL and names no table is `other`.
const WRITES_SQL = `${OWN_QUERY_MARKER} SELECT s.query, s.rows::float8 AS rows, s.wal_records::float8 AS wal
  FROM pg_stat_statements s JOIN pg_database d ON d.oid = s.dbid
  WHERE d.datname = $1 AND s.query !~* $2
    AND (s.wal_records > 0 OR (s.rows > 0 AND s.query ~* '\\m(insert|update|delete|merge)\\M'))`;

// The functions Postgres itself has: the maintenance database holds no other.
const BUILT_IN_SQL = `${OWN_QUERY_MARKER} SELECT DISTINCT proname AS name FROM pg_catalog.pg_proc`;

// The statements that read tables, by their text (`readTables` decides which).
const READS_SQL = `${OWN_QUERY_MARKER} SELECT s.query, s.calls::float8 AS calls
  FROM pg_stat_statements s JOIN pg_database d ON d.oid = s.dbid
  WHERE d.datname = $1 AND s.query !~* $2 AND s.calls > 0
    AND s.query ~* '\\m(from|join)\\M'`;

/** Statement texts parsed for their tables, kept: the same few texts come back at every read. */
const MAX_PARSED = 5000;

export interface CounterReader {
  /** Current cumulative counters; reconnects once when a connection was dropped. */
  read(): Promise<DbCounters>;
  /**
   * Table → calls so far of the app's statements that read it (`readTables`), keyed
   * like DbCounters.rows. Read apart from `read`: only around a request asked alone (base's second asks).
   */
  reads(): Promise<Record<string, number>>;
  close(): Promise<void>;
}

/** `"Task"`, `public."Task"`, `only audit.log`, `"db"."s"."t"` → [name parts], and the end index. */
function readName(sql: string, from: number): { parts: string[]; end: number } | null {
  const parts: string[] = [];
  let i = from;
  for (;;) {
    let part: string;
    if (sql[i] === '"') {
      let j = i + 1;
      let text = "";
      for (; j < sql.length; j++) {
        if (sql[j] === '"') {
          if (sql[j + 1] === '"') {
            text += '"';
            j++;
          } else break;
        } else text += sql[j];
      }
      if (j >= sql.length) return null;
      part = text;
      i = j + 1;
    } else {
      const m = /^[A-Za-z_\u0080-\uffff][\w$\u0080-\uffff]*/.exec(sql.slice(i));
      if (!m) return null;
      part = m[0].toLowerCase(); // unquoted names are folded to lower case
      i += m[0].length;
    }
    parts.push(part);
    if (sql[i] !== ".") return { parts, end: i };
    i++;
  }
}

/** Skips whitespace and comments. */
function skipBlank(sql: string, from: number): number {
  let i = from;
  for (;;) {
    const rest = sql.slice(i);
    const m = /^(?:\s+|--[^\n]*|\/\*[\s\S]*?\*\/)/.exec(rest);
    if (!m) return i;
    i += m[0].length;
  }
}

/** Reads a keyword at `i` (case-insensitive); returns the lower-cased word and the end index. */
function readWord(sql: string, i: number): { word: string; end: number } | null {
  const m = /^[A-Za-z_]+/.exec(sql.slice(i));
  return m ? { word: m[0].toLowerCase(), end: i + m[0].length } : null;
}

/** Index after the balanced `( ... )` starting at `i`, honouring string literals and quoted names. */
function skipParens(sql: string, i: number): number | null {
  let depth = 0;
  for (let j = i; j < sql.length; j++) {
    const c = sql[j];
    if (c === "'" || c === '"') {
      for (j++; j < sql.length; j++) {
        if (sql[j] === c) {
          if (sql[j + 1] === c) j++;
          else break;
        }
      }
    } else if (c === "(") depth++;
    else if (c === ")" && --depth === 0) return j + 1;
  }
  return null;
}

/** Index of the main statement after `WITH [RECURSIVE] name [(cols)] AS [[NOT] MATERIALIZED] (...), ...`. */
function skipWith(sql: string, from: number): number | null {
  let i = skipBlank(sql, from);
  const recursive = readWord(sql, i);
  if (recursive?.word === "recursive") i = skipBlank(sql, recursive.end);
  for (;;) {
    const name = readName(sql, i);
    if (!name) return null;
    i = skipBlank(sql, name.end);
    if (sql[i] === "(") {
      const end = skipParens(sql, i);
      if (end === null) return null;
      i = skipBlank(sql, end);
    }
    const as = readWord(sql, i);
    if (as?.word !== "as") return null;
    i = skipBlank(sql, as.end);
    for (let w = readWord(sql, i); w && ["not", "materialized"].includes(w.word); ) {
      i = skipBlank(sql, w.end);
      w = readWord(sql, i);
    }
    const end = skipParens(sql, i);
    if (end === null) return null;
    i = skipBlank(sql, end);
    if (sql[i] !== ",") return i;
    i = skipBlank(sql, i + 1);
  }
}

/** The table an INSERT / UPDATE / DELETE / MERGE statement writes to (see `writeOf`); null for anything else. */
export const writtenTable = (query: string): string | null => writeOf(query)?.table ?? null;

/**
 * The table an INSERT / UPDATE / DELETE / MERGE statement writes to, keyed like DbCounters.rows:
 * the bare name in `public`, "schema.table" elsewhere — and the kind of statement. Null for anything
 * else. Works on the normalized text of pg_stat_statements (`$1` for constants); `WITH ... INSERT` and
 * friends count (as the main statement's kind), a SELECT with a writable CTE does not. An upsert
 * (`INSERT … ON CONFLICT DO UPDATE`) is an insert: its text cannot say which rows it updated.
 */
export function writeOf(query: string): { table: string; op: WriteOp } | null {
  let i = skipBlank(query, 0);
  let head = readWord(query, i);
  if (head?.word === "with") {
    const main = skipWith(query, head.end);
    if (main === null) return null;
    i = main;
    head = readWord(query, i);
  }
  if (!head) return null;
  i = skipBlank(query, head.end);
  const skip = (...words: string[]): boolean => {
    const w = readWord(query, i);
    if (!w || !words.includes(w.word)) return false;
    i = skipBlank(query, w.end);
    return true;
  };
  // Any other word is no write (`default` below).
  const op = head.word as WriteOp;
  switch (op) {
    case "insert":
    case "merge":
      if (!skip("into")) return null;
      break;
    case "delete":
      if (!skip("from")) return null;
      break;
    case "update":
      break;
    default:
      return null;
  }
  skip("only");
  const name = readName(query, i);
  const table = name ? tableKey(name.parts) : null;
  return table === null ? null : { table, op };
}

/** A table's name parts as DbCounters.rows keys it: the bare name in `public`, "schema.table" elsewhere. */
function tableKey(parts: string[]): string | null {
  const table = parts[parts.length - 1];
  const schema = parts[parts.length - 2] ?? "public";
  if (table === undefined) return null;
  return schema === "public" ? table : `${schema}.${table}`;
}

/** Statements that wrote WAL and changed no data: a transaction's own words, a cursor's, upkeep. */
const NO_DATA = new Set(
  "begin start commit end rollback abort savepoint release set reset show discard listen unlisten notify declare fetch move close prepare deallocate lock analyze vacuum checkpoint explain reindex".split(
    " ",
  ),
);
/** Words of the grammar a bracket may follow; a name followed by one is a function's. */
const NOT_FUNCTION = new Set(
  "in any all some exists values and or not as on using by select from where when then else case having over filter within group order union intersect except limit offset distinct cast coalesce nullif greatest least row array grouping cube rollup sets extract overlay position substring trim lateral join inner left right full cross only materialized with recursive returning between like ilike is xmlelement xmlforest json_object json_array json_value json_query json_exists json_table numeric decimal varchar char character bit varying time timestamp interval float partition rows range groups".split(
    " ",
  ),
);
const WRITING_CTE =
  /\b(insert\s+into|delete\s+from|merge\s+into|update\s+[^\s(]+\s+(as\s+\S+\s+)?set)\b/i;
const CALL = /([A-Za-z_][\w$]*)"?\s*\(/g;

/**
 * Whether a statement that wrote WAL and names no table it writes to (`writeOf` — null) may have changed data all the same: a
 * function of the project's under a SELECT (`builtIn` — Postgres's own), a writable CTE, COPY, TRUNCATE, CALL. A plain read writes
 * WAL too, for the marks it leaves on the rows it looked at: it changed nothing.
 */
export function writesUnnamed(query: string, builtIn: ReadonlySet<string>): boolean {
  const head = readWord(query, skipBlank(query, 0))?.word;
  if (!head || NO_DATA.has(head)) return false;
  if (!["select", "with", "values", "table"].includes(head)) return true;
  if (WRITING_CTE.test(query)) return true;
  const text = query.replace(/'(?:[^']|'')*'/g, "''");
  return [...text.matchAll(CALL)].some(([, name = ""]) => {
    const n = name.toLowerCase();
    return !NOT_FUNCTION.has(n) && !builtIn.has(n);
  });
}

/** Words that may follow a table's name in FROM and are not its alias. */
const NOT_ALIAS = new Set([
  "where",
  "join",
  "inner",
  "left",
  "right",
  "full",
  "cross",
  "natural",
  "on",
  "using",
  "group",
  "order",
  "limit",
  "offset",
  "having",
  "window",
  "union",
  "intersect",
  "except",
  "for",
  "returning",
  "set",
  "fetch",
  "tablesample",
]);

/** A word of the statement: a keyword or a bare name. */
const WORD = /[A-Za-z_][\w$]*/y;

/**
 * The tables a statement reads — every name after FROM or JOIN (and the next ones
 * of a comma list), keyed like DbCounters.rows. A subquery, a function (`FROM unnest($1)`) and a name inside a string
 * are not tables. Generous on purpose: `DELETE FROM t` reads `t`, `EXTRACT(year FROM "createdAt")` names a column no
 * statement writes — a table too many costs nothing, one missing is a verdict that should not be.
 */
export function readTables(query: string): string[] {
  const out = new Set<string>();
  const names = (from: number) => {
    let j = skipBlank(query, from);
    const only = readWord(query, j);
    if (only?.word === "only") j = skipBlank(query, only.end);
    if (query[j] === "(") return;
    const name = readName(query, j);
    if (!name) return;
    let k = skipBlank(query, name.end);
    if (query[k] === "(") return;
    const key = tableKey(name.parts);
    if (key !== null) out.add(key);
    const as = readWord(query, k);
    if (as?.word === "as") k = skipBlank(query, as.end);
    if (as?.word === "as" || query[k] === '"' || (as && !NOT_ALIAS.has(as.word))) {
      const alias = readName(query, k);
      if (alias) k = skipBlank(query, alias.end);
    }
    if (query[k] === ",") names(k + 1);
  };
  for (let i = 0; i < query.length; ) {
    const c = query[i];
    if (c === "'" || c === '"') {
      // A string or a quoted name: nothing inside is a keyword.
      let j = i + 1;
      for (; j < query.length; j++) {
        if (query[j] === c) {
          if (query[j + 1] === c) j++;
          else break;
        }
      }
      i = j + 1;
      continue;
    }
    if ((c === "-" && query[i + 1] === "-") || (c === "/" && query[i + 1] === "*")) {
      // A comment (one never closed: the rest of the text).
      const end = skipBlank(query, i);
      i = end > i ? end : query.length;
      continue;
    }
    WORD.lastIndex = i;
    const m = WORD.exec(query);
    if (!m) {
      i++;
      continue;
    }
    i += m[0].length;
    const word = m[0].toLowerCase();
    if (word === "from" || word === "join") names(i);
  }
  return [...out];
}

/**
 * One lazily opened connection that is replaced after a failure. It answers one question at a time:
 * pg 8 queues a question asked while another runs, warns that this is deprecated, and pg 9 drops it
 * — a read asks two, and the observer reads again before an earlier read is back.
 */
class Link {
  /**
   * The connection being opened or open: whoever asks while it is not open yet waits for this one.
   */
  private opening: Promise<pgClient.Client> | null = null;
  /** The last question asked, answered or not: the next one is asked after it. */
  private turn: Promise<unknown> = Promise.resolve();

  constructor(private readonly config: pgClient.ClientConfig) {}

  private open(): Promise<pgClient.Client> {
    if (this.opening) return this.opening;
    const client = new pgClient.Client(this.config);
    const opening = client.connect().then(() => client);
    this.opening = opening;
    // An idle connection that dies emits "error"; unhandled it would crash the host.
    client.on("error", () => this.forget(opening));
    // A failed opening is forgotten before anyone waiting on it can ask again.
    opening.catch(() => {
      this.forget(opening);
      void client.end().catch(() => undefined);
    });
    return opening;
  }

  private forget(opening: Promise<pgClient.Client>) {
    if (this.opening === opening) this.opening = null;
  }

  query<R extends pgClient.QueryResultRow>(sql: string, values?: unknown[]): Promise<R[]> {
    const answer = this.turn.then(() => this.ask<R>(sql, values));
    this.turn = answer.catch(() => undefined);
    return answer;
  }

  private async ask<R extends pgClient.QueryResultRow>(
    sql: string,
    values?: unknown[],
  ): Promise<R[]> {
    for (let attempt = 0; ; attempt++) {
      const opening = this.open();
      try {
        const client = await opening;
        return (await client.query<R>(sql, values)).rows;
      } catch (err) {
        // Only the connection this question used: another may have replaced it by now.
        await this.drop(opening);
        if (attempt > 0) throw err; // reconnect once, then give up
      }
    }
  }

  private async drop(opening: Promise<pgClient.Client> | null = this.opening): Promise<void> {
    if (!opening) return;
    this.forget(opening);
    const client = await opening.catch(() => undefined);
    await client?.end().catch(() => undefined);
  }

  close(): Promise<void> {
    return this.drop();
  }
}

/** `url` is the app database URL of one version (see pg.instanceUrl). */
export function createCounterReader(url: string): CounterReader {
  const database = decodeURIComponent(new URL(url).pathname.replace(/^\//, "")) || "postgres";
  const maintenanceUrl = new URL(url);
  maintenanceUrl.pathname = "/postgres";
  const maintenance = new Link({
    connectionString: maintenanceUrl.toString(),
    connectionTimeoutMillis: 5_000,
  });
  const parsed = new Map<string, string[]>();
  /** Postgres's own functions, asked once a statement needs them. */
  let builtIn: Promise<ReadonlySet<string>> | null = null;
  const builtInNames = () => {
    builtIn ??= maintenance
      .query<{ name: string }>(BUILT_IN_SQL)
      .then((names) => new Set(names.map((n) => n.name)));
    builtIn.catch(() => {
      builtIn = null;
    });
    return builtIn;
  };
  /** What a statement writes, by its text; `unnamed` — one that names no table writes all the same, asked once it did. */
  const judged = new Map<string, { write: ReturnType<typeof writeOf>; unnamed?: boolean }>();
  const judge = (query: string) => {
    let is = judged.get(query);
    if (!is) {
      if (judged.size >= MAX_PARSED) judged.clear();
      is = { write: writeOf(query) };
      judged.set(query, is);
    }
    return is;
  };

  return {
    async read() {
      const [calls, writes] = await Promise.all([
        maintenance.query<{ calls: number; since: number }>(CALLS_SQL, [
          database,
          OWN_STATEMENTS,
          DRIVER_PING.source,
        ]),
        maintenance.query<{ query: string; rows: number; wal: number }>(WRITES_SQL, [
          database,
          OWN_STATEMENTS,
        ]),
      ]);
      const rows: Record<string, number> = {};
      const ops: NonNullable<DbCounters["ops"]> = {};
      let other = 0;
      for (const w of writes) {
        const is = judge(w.query);
        const { write } = is;
        if (write === null) {
          if (w.wal <= 0) continue;
          is.unnamed ??= writesUnnamed(w.query, await builtInNames());
          if (is.unnamed) other += w.wal;
          continue;
        }
        if (!w.rows) continue;
        const { table, op } = write;
        rows[table] = (rows[table] ?? 0) + w.rows;
        const kinds = ops[table] ?? {};
        kinds[op] = (kinds[op] ?? 0) + w.rows;
        ops[table] = kinds;
      }
      return { calls: calls[0]?.calls ?? 0, rows, ops, other, since: calls[0]?.since };
    },
    async reads() {
      const statements = await maintenance.query<{ query: string; calls: number }>(READS_SQL, [
        database,
        OWN_STATEMENTS,
      ]);
      const out: Record<string, number> = {};
      for (const s of statements) {
        let tables = parsed.get(s.query);
        if (!tables) {
          if (parsed.size >= MAX_PARSED) parsed.clear();
          tables = readTables(s.query);
          parsed.set(s.query, tables);
        }
        for (const t of tables) out[t] = (out[t] ?? 0) + s.calls;
      }
      return out;
    },
    async close() {
      await maintenance.close();
    },
  };
}
