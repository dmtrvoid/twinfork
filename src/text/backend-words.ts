// The words of the backend's findings, in one place (src/backend/compare.ts says them): what an item
// of an API answer or of the action's database work says before → after and on its line; the list's
// titles of the database items and the schema items' words (src/compare/observation.ts says them).
// Plain strings and functions over strings and numbers, a leaf.
import { counted } from "./labels.js";

/** «12 queries», «1 row». */
export const queriesWord = (n: number): string => counted(n, "query", "queries");
export const rowsWord = (n: number): string => counted(n, "row", "rows");

/** An answer that is not JSON, where the other version's was. */
export const NOT_JSON = "not JSON";

/** The words of a request's item (api-status, api-shape, slower); `at` — «GET /api/tasks». */
export const API_WORDS = {
  /** The side of a request one version did not make. */
  noRequest: "no request",
  onlyOne: (at: string, goneInBranch: boolean): string =>
    `${at}: request only ${goneInBranch ? "on base" : "in branch"}`,
  status: (at: string, before: string, after: string): string => `${at}: ${before} → ${after}`,
  noLongerJson: "response is no longer JSON",
  nowJson: "response is now JSON",
  /** Two shapes that read the same in short: the item still says which is which. */
  oldShape: "old shape",
  newShape: "new shape",
  /** `change` — describeShapeChange of src/http-shape/shape.ts, or "" when it has no words. */
  shape: (change: string): string => `response: ${change || "response shape changed"}`,
  ms: (ms: number): string => `${ms} ms`,
  slower: (at: string, before: number, after: number, samples: number): string =>
    `${at}: median ${before} → ${after} ms (${samples} samples)`,
  /**
   * A request the branch made at a page load
   * that base never made in the session — its title, its line, and its card's «Status» and «Backend».
   */
  newRequest: (at: string): string => `+ Request ${at}`,
  newInBranch: (status: string): string => `new in branch · ${status}`,
  /**
   * A request's cookies and CORS headers. `before` / `after` say what each version does, the
   * line what changed; a cookie is named and its attributes told, its value never (src/http-shape/headers.ts).
   */
  headers: {
    /** A side of a cookie: `attrs` null — the version sets none of that name. */
    cookieSide: (name: string, attrs: string | null): string =>
      attrs === null ? `no ${name} cookie` : `${name} cookie${attrs ? ` (${attrs})` : ""}`,
    /** A side of a CORS header: `value` null — the version does not say it. */
    corsSide: (name: string, value: string | null): string =>
      value === null ? `no ${name}` : `${name}: ${value}`,
    cookieSet: (name: string, attrs: string): string =>
      `sets cookie ${name}${attrs ? ` (${attrs})` : ""}`,
    cookieGone: (name: string): string => `no longer sets cookie ${name}`,
    cookieChanged: (name: string, before: string, after: string): string =>
      `cookie ${name}: ${before || "no attributes"} → ${after || "no attributes"}`,
    corsAdded: (name: string, value: string): string => `adds ${name}: ${value}`,
    corsGone: (name: string): string => `drops ${name}`,
    corsChanged: (name: string, before: string, after: string): string =>
      `${name}: ${before} → ${after}`,
    line: (at: string, says: readonly string[]): string => `${at}: ${says.join("; ")}`,
    /** The line on a card: the request stands above it, a cookie's attributes on the open card. */
    card: (at: string, line: string): string =>
      line
        .replace(`${at}: `, "")
        .replace(/(^|; )sets cookie (\S+)(?: \([^)]*\))?/g, "$1the server now sets the cookie “$2”")
        .replace(/^t/, "T"),
  },
  /** The card's keys and their quiet lines. */
  statusKey: "Status",
  checked: "check request in base: same address, GET, no body",
  unchecked: "base made no such request in this session",
  backendKey: "Backend",
  endpoint: "the endpoint of this request",
} as const;

/**
 * The words of an action's database items (queries, writes). «Not measured» is no item: the panel's
 * line says it (portal/app/compare/panel/noteWords.ts).
 */
export const DB_WORDS = {
  queries: (before: number, after: number): string => `DB queries ${before} → ${after} per action`,
  noWrite: "no write",
  write: (table: string): string => `write to ${table}`,
  writeGone: (table: string): string => `write to ${table} gone`,
  moreOrFewer: (table: string, more: boolean): string =>
    `write to ${table}: ${more ? "more" : "fewer"} rows`,
  newTable: (table: string, rows: number): string =>
    `the action writes to table ${table} (${rowsWord(rows)}); base wrote nothing there`,
  goneLine: (table: string, rows: number): string =>
    `write to ${table} gone: base ${rowsWord(rows)} per action, branch none`,
  rowsLine: (table: string, before: number, after: number): string =>
    `write to ${table} · rows: ${before} → ${after} per action`,
  /**
   * One writing request sent more or fewer times in the action — «POST /api/notes: more
   * requests», «POST /api/notes · requests: 1 → 2 per action». The counts are measurements: only the line has them.
   */
  requestsMoreOrFewer: (at: string, more: boolean): string =>
    `${at}: ${more ? "more" : "fewer"} requests`,
  requestsLine: (at: string, before: number, after: number): string =>
    `${at} · requests: ${before} → ${after} per action`,
  /** The list's titles of the items, by the page the action happened on: «DB queries · /projects/p-1». */
  queriesTitle: (page: string): string => `DB queries · ${page}`,
  writesTitle: (page: string): string => `DB writes · ${page}`,
  /**
   * The rows a step only the branch could do
   * wrote to a table — «Writes · answers +1 row» — and its line, «after “Answer” in branch only». `subject` — what the
   * step acted on (src/compare/steps.ts `stepSubject`: a click is said by what it pressed).
   */
  aloneTitle: (table: string, rows: number): string => `Writes · ${table} +${rowsWord(rows)}`,
  afterStep: (subject: string): string => `after ${subject} in branch only`,
} as const;

/** The words of the schema items, one per change of the pair's schema diff. */
export const SCHEMA_WORDS = {
  /** The word of each kind of object (English nouns need no gender). */
  what: {
    table: "Table",
    column: "Column",
    index: "Index",
    constraint: "Constraint",
    enum: "Enum",
    view: "View",
    sequence: "Sequence",
    trigger: "Trigger",
    function: "Function",
    policy: "RLS policy",
    rls: "Table RLS",
  },
  /** What was done to it (English verbs need no gender). */
  done: { added: "added", removed: "removed", changed: "changed", renamed: "renamed" },
  /** Row level security is switched, not added. */
  switched: { added: "enabled", removed: "disabled", changed: "changed", renamed: "renamed" },
  /** «Table audit_log»; a rename — «Column Task.dueDate → Task.deadline». */
  label: (word: string, object: string, from?: string): string =>
    from === undefined ? `${word} ${object}` : `${word} ${from} → ${object}`,
  /** A changed definition: «'a' → 'a', 'b'». */
  changed: (before: string, after: string): string => `${before} → ${after}`,
  /** «added · timestamp(3) null», «renamed · timestamp(3)», «removed». */
  line: (done: string, definition?: string): string =>
    `${done}${definition ? ` · ${definition}` : ""}`,
} as const;
