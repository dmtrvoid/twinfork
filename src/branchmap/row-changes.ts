// A migration that changes rows already in the
// database says so itself — one in SQL, and one in code, by its query builder's calls. Its schema change is an item, what it does to the rows is none: a version's migrations run on an empty
// database, before its seed (src/pairs/steps.ts), so no screen shows it. Read from the lines the branch added, by the words the
// statements start with: what the rows become is for the person to read.
import { MAX_TEXT } from "./edit-touches.js";
import type { DiffFile, RowChange } from "./types.js";

/** A file of migrations in SQL: `migrations/…`, `db/migrate/…`, `drizzle/…`; not the way back (`down.sql`, `….undo.sql`, `U1__x.sql`). */
const MIGRATION = /(^|\/)(migrations?|migrate|drizzle)\/.*\.sql$/i;
const DOWN = /(^|[/._-])(down|undo|rollback|revert)\.sql$|(^|\/)U\d[^/]*__[^/]*\.sql$/i;
/** Where the way back starts in a file of both (goose, dbmate). */
const DOWN_PART = /^--\s*(\+goose\s+down|migrate:down)\b/i;

/** How much of a script is read: a dump in one migration is megabytes on a few lines. */
const READ = 100_000;

/** What a `DO` runs as a string: `EXECUTE '…'`, `EXECUTE format('…`. */
const EXECUTES = /\bEXECUTE\s*(?:format\s*\(\s*)?$/i;

/**
 * The statements of a script: comments and quoted words are gone, the body of a `DO` is its statements, what it executes as a
 * string too.
 */
export function statementsOf(sql: string, body = false): string[] {
  const out: string[] = [];
  let cur = "";
  const end = () => {
    if (cur.trim()) out.push(cur.trim());
    cur = "";
  };
  for (let i = 0; i < sql.length; ) {
    const rest = sql.slice(i);
    // psql's own line (`\set ON_ERROR_STOP on`) ends with the line, not with «;».
    const own = cur.trim() ? undefined : /^\\[^\n]*/.exec(rest)?.[0];
    if (own !== undefined) {
      i += own.length;
      continue;
    }
    // Inside a name (`a$b$`) it opens nothing.
    const dollar = /[\w$]$/.test(cur) ? undefined : /^\$(?:[A-Za-z_]\w*)?\$/.exec(rest)?.[0];
    const skip =
      /^--[^\n]*/.exec(rest)?.[0] ??
      (rest.startsWith("/*") ? blockComment(rest) : undefined) ??
      // E'…' has escapes, a plain string only doubled quotes.
      (/[eE]$/.test(cur) && !/\w[eE]$/.test(cur)
        ? /^'(?:[^'\\]|\\[\s\S]|'')*'?/.exec(rest)?.[0]
        : undefined) ??
      /^'(?:[^']|'')*'?/.exec(rest)?.[0] ??
      /^"(?:[^"]|"")*"?/.exec(rest)?.[0];
    if (skip !== undefined) {
      if (body && skip.startsWith("'") && EXECUTES.test(cur))
        out.push(...statementsOf(skip.slice(1, -1).replaceAll("''", "'")));
      cur += " ";
      i += skip.length;
    } else if (dollar !== undefined) {
      const close = sql.indexOf(dollar, i + dollar.length);
      const inside = sql.slice(i + dollar.length, close < 0 ? undefined : close);
      if (/^do\b/i.test(cur.trim())) out.push(...statementsOf(inside, true));
      cur += " ";
      i = close < 0 ? sql.length : close + dollar.length;
    } else if (sql[i] === ";") {
      end();
      i++;
    } else {
      cur += sql[i++];
    }
  }
  end();
  return out;
}

/** A block comment from its start, nested ones in it; not closed — the rest. */
function blockComment(s: string): string {
  let depth = 0;
  for (const m of s.matchAll(/\/\*|\*\//g)) {
    depth += m[0] === "/*" ? 1 : -1;
    if (depth === 0) return s.slice(0, m.index + 2);
  }
  return s;
}

/** What a statement does to rows already there; a block's words («BEGIN», «IF … THEN») may stand before it. */
function rowWords(statement: string): string[] {
  const s = statement.replace(/\s+/g, " ").toUpperCase();
  const first =
    /^(?:(?:BEGIN|ELSE|LOOP|(?:IF|ELSIF|WHEN|FOR|WHILE|DECLARE)\b.*?\b(?:THEN|LOOP|BEGIN)) )*(\w+)/.exec(
      s,
    )?.[1];
  if (first === "UPDATE" || first === "DELETE" || first === "TRUNCATE" || first === "MERGE")
    return [first];
  if (first === "INSERT")
    return /\bON CONFLICT\b.*\bDO UPDATE\b/.test(s) ? ["INSERT … DO UPDATE"] : [];
  // Its parts may write too: «WITH gone AS (DELETE FROM a …) UPDATE b …».
  if (first === "WITH")
    return [...s.matchAll(/(?<!\bFOR |\bKEY |\bDO )\b(UPDATE|DELETE FROM|MERGE INTO)\b/g)].map(
      (w) => (w[1] as string).split(" ")[0] as string,
    );
  return [];
}

/** The statements of a migration the branch added that change existing rows, counted by their word; none — []. */
export function rowChangesOf(f: Pick<DiffFile, "path" | "status" | "plus">): RowChange[] {
  if (f.status === "deleted" || DOWN.test(f.path)) return [];
  if (MIGRATION_CODE.test(f.path)) {
    const { up, cut } = upOfCode(f.plus);
    return counted(codeRowWords(up), f.plus, cut);
  }
  if (!MIGRATION.test(f.path)) return [];
  const back = f.plus.findIndex((line) => DOWN_PART.test(line));
  const up = back < 0 ? f.plus : f.plus.slice(0, back);
  const sql = up.join("\n");
  return counted(
    { words: statementsOf(sql.slice(0, READ)).flatMap(rowWords), long: sql.length > READ },
    f.plus,
    back >= 0,
  );
}

/** The words counted; `long` — the text was read in part. `cut` — the way back was found: what the diff left out is not up. */
function counted(
  read: { words: string[]; long: boolean },
  plus: readonly string[],
  cut: boolean,
): RowChange[] {
  const counts = new Map<string, number>();
  for (const word of read.words) counts.set(word, (counts.get(word) ?? 0) + 1);
  // The diff keeps the first `MAX_TEXT` lines, a script of data is not read to its end: there may be more below.
  const more = read.long || (!cut && plus.length >= MAX_TEXT);
  return [...counts].map(([word, n]) => ({ word, n, ...(more ? { more: true as const } : {}) }));
}

// A migration in code — Knex, Sequelize, TypeORM, a script of
// Prisma or Drizzle in a folder of migrations — changes rows by its query builder's calls and by the SQL it runs as a string.

/** A migration in code: `migrations/…`, `db/migrate/…` of JS or TS (not the types of one). */
const MIGRATION_CODE = /(^|\/)(migrations?|migrate)\/(?:.*\/)?[^/]+(?<!\.d)\.[cm]?[jt]s$/i;
/** Where the way back starts, and where the way up starts again (a file may hold `down` first). */
const CODE_DOWN =
  /^(?:export\s+(?:async\s+)?function\s+down\b|export\s+(?:const|let)\s+down\b|(?:module\.)?exports\.down\b|(?:(?:public|private|protected)\s+)?(?:async\s+)?down\s*\(|down\s*:\s*(?:async\b|function\b|\())/;
const CODE_UP =
  /^(?:export\s+(?:async\s+)?function\s+up\b|export\s+(?:const|let)\s+up\b|(?:module\.)?exports\.up\b|(?:(?:public|private|protected)\s+)?(?:async\s+)?up\s*\(|up\s*:\s*(?:async\b|function\b|\())/;

/**
 * The lines of a migration in code that go up: the way back (`down`) is left out, wherever it stands. `cut` — the lines end inside
 * the way back, so what the diff left out is not up (as `DOWN_PART` in a script of SQL).
 */
function upOfCode(plus: readonly string[]): { up: string; cut: boolean } {
  let down = false;
  const out: string[] = [];
  for (const line of plus) {
    if (CODE_DOWN.test(line)) down = true;
    else if (CODE_UP.test(line)) down = false;
    if (!down) out.push(line);
  }
  return { up: out.join("\n"), cut: down };
}

/** The calls of a query builder that change rows already there, by the word of SQL each is. */
const CALLS: ReadonlyArray<readonly [RegExp, string]> = [
  // Knex, Prisma, Drizzle: `knex('a').update(…)`, `prisma.a.update(…)`, `db.update(a)`; Sequelize's `bulkUpdate`.
  [/\.\s*(?:update|updateMany|bulkUpdate)\s*\(/g, "UPDATE"],
  [/\.\s*(?:del|delete|deleteMany|bulkDelete)\s*\(/g, "DELETE"],
  [/\.\s*truncate\s*\(/g, "TRUNCATE"],
  // An insert that rewrites the row it meets: Knex's `onConflict(…).merge()`, Drizzle's `onConflictDoUpdate`, Prisma's `upsert`.
  [
    /\.\s*onConflict\s*\([^()]*\)\s*\.\s*merge\s*\(|\.\s*onConflictDoUpdate\s*\(|\.\s*upsert\s*\(/g,
    "INSERT … DO UPDATE",
  ],
];

/** A string the code runs as SQL: `knex.raw(…)`, `query(…)`, `$executeRaw\`…\``, `sql\`…\``, `execute(…)`. */
const RUNS_SQL =
  /(?:\b(?:raw|query|execute|exec|run|sql)|\$(?:executeRaw|executeRawUnsafe|queryRaw|queryRawUnsafe))\s*\(?$/;

/** What a migration in code does to rows already there: its builder's calls, and the statements of the SQL it runs. */
function codeRowWords(code: string): { words: string[]; long: boolean } {
  const text = code.slice(0, READ);
  const words: string[] = [];
  let rest = "";
  for (let i = 0; i < text.length; ) {
    const ch = text[i] as string;
    const comment = text.startsWith("//", i)
      ? text.indexOf("\n", i)
      : text.startsWith("/*", i)
        ? text.indexOf("*/", i + 2) + 1
        : undefined;
    if (comment !== undefined) {
      i = comment <= 0 ? text.length : comment + 1;
      rest += " ";
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      const end = closeOf(text, i, ch);
      // `${…}` of a template is a value: a placeholder in the statement.
      const inner = text.slice(i + 1, end).replace(/\$\{[^}]*\}/g, "?");
      if (RUNS_SQL.test(rest.trimEnd())) words.push(...statementsOf(inner).flatMap(rowWords));
      rest += '""';
      i = end + 1;
      continue;
    }
    rest += ch;
    i++;
  }
  for (const [re, word] of CALLS) for (const _ of rest.matchAll(re)) words.push(word);
  return { words, long: code.length > READ };
}

/** The index of the quote that closes the string opened at `start`; none — the end. */
function closeOf(text: string, start: number, quote: string): number {
  for (let i = start + 1; i < text.length; i++) {
    if (text[i] === "\\") i++;
    else if (text[i] === quote) return i;
  }
  return text.length;
}
