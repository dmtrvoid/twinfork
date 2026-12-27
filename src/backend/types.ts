// Contract between the backend observers (traces and thresholds — src/backend; database
// counters and schema — src/db) and the compare session. Owned by the main session:
// the pieces implement it and never change it.
import type { MaskedLater } from "../data/normalize.js";
import type { Json, WrittenIn } from "../data/types.js";
import type { HeaderFacts } from "../http-shape/headers.js";
import type { Side } from "../types.js";

/** One request that went through a version's proxy. */
export interface Trace {
  side: Side;
  /** Date.now() when the request reached the proxy. */
  t0: number;
  /** Until the response ended. */
  ms: number;
  method: string;
  /** Path without the query: /api/projects/proj-website-redesign/tasks. */
  path: string;
  status: number;
  /** Canonical shape of a JSON response body (see jsonShape); null — not JSON or too large. */
  shape: string | null;
  /** Parameters sorted by name, values masked («a=0&b=2»); "" — none. */
  query?: string;
  /** The request body as canonical masked JSON, raw text if not JSON; null — none. */
  body?: string | null;
  /**
   * The JSON response, masked and cut (src/data/normalize.ts) — the proxy's copy is masked
   * when first asked for (`maskedNow`); absent — not JSON.
   */
  value?: Json | MaskedLater;
  /**
   * A JSON response the proxy did not read — larger than its limit, or cut off,
   * in an unknown encoding; absent — read, or not JSON at all.
   */
  noValue?: "too-large" | "unread";
  /**
   * A stream, not one answer — an event stream, or a chunked body still open after a few
   * seconds. Its time is the connection's, not a response time; the observer stopped counting it
   * as in flight when it turned out to be one.
   */
  stream?: true;
  /**
   * What the answer's headers say that a review wants — the cookies it sets (name and
   * attributes, never the value) and its CORS headers (src/http-shape/headers.ts); absent — it has neither.
   */
  headers?: HeaderFacts;
  /**
   * A scenario's answer step set this request's answer (empty, 500, many rows) —
   * alike in both versions, it is not the server's to compare: no backend finding, never asked again.
   */
  answered?: true;
}

/**
 * Noise by experience: what the version's server answered when the proxy asked a
 * request of the page once more — the status and, for a JSON answer, its shape and masked value, as a
 * trace has them.
 */
export type Reanswer = Pick<Trace, "status" | "shape" | "value" | "noValue">;

/**
 * Asks the version's server the same safe request (a GET of the app's data) once more, beside the
 * page: nothing goes to the browser. Null — no answer (the server failed or took too long).
 */
export type AskAgain = () => Promise<Reanswer | null>;

/** A span of Date.now() time in each version: what the pair keeper is asked about. */
export type Windows = Record<Side, { t0: number; t1: number }>;

/**
 * What the versions wrote over a span of time — the «Decide» journal's «the step wrote nothing» (src/compare/decide-log.ts):
 * the requests of a writing method (not GET, HEAD, OPTIONS) that reached each version's app, and the rows each version's
 * database grew by. Whatever wrote counts — a step, a timer of the page, the app's background: «nothing» is a claim only
 * when every part of it is known.
 */
export interface WroteFact {
  /** «POST /api/expenses» of each version, in order; null — the version's traces kept do not reach back to the span's start. */
  requests: Record<Side, string[] | null>;
  /** Rows grown by table and kind of statement (`opRows`); null — not measured (no counters, no sample before the span). */
  rows: Record<Side, Record<string, number> | null>;
}

/**
 * The spans to read each version's data requests in, and how far the reader has them
 * (`after` — the highest `RequestFact.seq` it
 * read in the span; the keeper answers only what came after it — from `t0` on, whatever `t1` (a
 * request that began past the asked «now» comes after the cursor and would be lost behind it).
 * Without `after`: the whole span, unnumbered.
 */
export type RequestWindows = Record<Side, { t0: number; t1: number; after?: number }>;

/**
 * One action the compare session observed, as it closed it: when it ran in each version. It is the
 * body of the keeper's `POST /actions` as is — the keeper checks it and hands it to the pair's observer
 * whole, so a new mark of a window is one field here, not one per layer.
 */
export interface ObservedAction {
  /** Action number from the compare session; the same in both versions. */
  act: number;
  windows: Windows;
  /** A mirrored action: requests made by one version only are reported too (compareAction). */
  oneSided: boolean;
  /**
   * A page load's window closed by its time limit — not because both versions settled on
   * the page or the next page began. A version may still be waiting for its page then (the keeper
   * knows it from the proxy): the keeper waits for that page and takes the version's window on to
   * where it settled there; a page that never came leaves the window not compared.
   */
  timedOut?: true;
  /**
   * A step done in one version only (not repeated in the other, or done with
   * mirroring off), its window `windows[only.side]` — from its start to that version's next action or the next document
   * Nothing is compared: the rows it wrote to that version's database are remembered on the pair
   * (src/backend/tables.ts) until the databases get their data anew — no findings (but see `noElement`).
   */
  only?: WrittenIn;
  /**
   * The step was done with mirroring on, and the other version has no such element —
   * it could not repeat it. Done so in the branch, what it wrote is the branch's alone: a writes item of it, saying the
   * step by its `subject` (what it acted on, src/compare/steps.ts `stepSubject`).
   */
  noElement?: { subject: string };
}

/** What the keeper found of an observed action. */
export interface ActionFindings {
  /** Its significant backend differences: list items. */
  findings: BackendFinding[];
  /**
   * Its database work was not measured — the counters are there, its window could not be
   * read by them; no list item, the session counts such actions (SessionState.unmeasured).
   */
  unmeasured: boolean;
  /**
   * By this action the pair's databases came to differ on a table, or came even on one
   * (src/backend/tables.ts) — what the keeper tells next to the answers read so far may be otherwise now: the session
   * reads them again whole. Absent — nothing moved.
   */
  parted?: true;
  /** Which of its data requests had their answers' shapes compared. Absent — not said. */
  shapes?: ActionShapes;
  /**
   * The requests (`requestKey`) whose shape is not compared because a version's answer was
   * too large to read; no list item, the session says them (SessionState.tooLarge). Absent — none.
   */
  tooLarge?: string[];
}

/** An action's data requests by `requestKey`: compared — a body in both versions; uncompared — any other. */
export interface ActionShapes {
  compared: string[];
  uncompared: string[];
  /** Asked in both, and each server said «not modified» (304): its answer is the one it gave before. Absent — none. */
  unchanged?: string[];
}

/** Database work of one version during an action. */
export interface DbDelta {
  /** Statements executed (pg_stat_statements calls), less the background. */
  queries: number;
  /**
   * Rows written per table: inserted + updated + deleted (pg_stat_statements rows of the writing
   * statements, src/db/counters.ts), less the background measured while the version was idle.
   */
  writes: Record<string, number>;
  /**
   * The window's API calls (JSON answers, not files): N+1 is more queries per call, not more calls —
   * counted from the same requests as the delta (src/backend/counter-timeline.ts).
   */
  calls: number;
}

/** A kind of writing statement, as its text says it (src/db/counters.ts). */
export type WriteOp = "insert" | "update" | "delete" | "merge";

/** Cumulative counters of a version's database at one moment. */
export interface DbCounters {
  calls: number;
  /** Table → rows written so far: inserted + updated + deleted (pg_stat_statements rows of the writing statements). */
  rows: Record<string, number>;
  /**
   * The same rows per table and kind of statement — an expense added in one version and one
   * paid in the other are as many rows, not the same write (src/backend/tables.ts). Absent — not told apart: `rows`.
   */
  ops?: Record<string, Partial<Record<WriteOp, number>>>;
  /**
   * WAL records so far of the statements that wrote and name no table they wrote to: a function of the project's called by
   * SELECT, a writable CTE under it, COPY, TRUNCATE. Of no table, so in no item: only «did anything write at all» reads it (data-ledger.ts).
   */
  other?: number;
  /**
   * When these counters began, ms: a server stopped and started goes on with them, one that was cut off (a kill, a power loss)
   * begins anew — with the writes in its tables and none in its counters.
   */
  since?: number;
}

/**
 * Whose a stretch of time in the pair's databases was: a play's of a way (`show`), the versions' own as they open and sign in with
 * the test user (`nobody`), that same sign-in in a page nobody sees (`unseen`: nobody's too, but only
 * while no version was opened on a screen — whoever says it does not see what the person does there), or all the rest — the person's (`own`).
 */
export const DATA_WRITERS = ["own", "show", "nobody", "unseen"] as const;
export type DataWriter = (typeof DATA_WRITERS)[number];

/**
 * What wrote to the pair's databases since they got their data (`dbLife`): a play of Twinfork's, anything else (the person, a
 * job of the app) — null where it is not known. What was `nobody`'s is neither.
 */
export interface DataFacts {
  shown: boolean | null;
  own: boolean | null;
}

/** Not known whose the writes are. */
export const UNKNOWN_DATA: DataFacts = { shown: null, own: null };

/** What one version did during one action. */
export interface ActionObservation {
  traces: Trace[];
  db: DbDelta | null;
  /**
   * Traces of a wider span around the window. The two versions' windows never line up
   * exactly (the other version navigates a moment later, auto login runs at its own time):
   * a request counts as missing only if it is missing here too.
   */
  nearby?: Trace[];
  /**
   * The version's counters exist but the action could not be measured by them (an earlier
   * request's statements ran into the window, or no closing sample was read in time); `db` is null.
   * Absent with `db` null — the version has no counters at all.
   */
  unmeasured?: true;
  /**
   * Of `traces`, those beside which pages out of sight (src/places/) ran in either version, for long enough to be taken for
   * «slower» (`crowdedBy`): their time may be that load's, not the code's. Absent — none.
   */
  crowded?: ReadonlySet<Trace>;
}

export type BackendKind =
  /** The structure of a JSON response changed. */
  | "api-shape"
  /** A request's status code changed (200 → 201, 403 → 401, 204 → 200), or a request is gone/new. */
  | "api-status"
  /** The answer sets another cookie or says other CORS headers. */
  | "api-headers"
  /** The response got slower beyond noise. */
  | "slower"
  /** Database statements per action grew by a multiple (N+1). */
  | "queries"
  /**
   * The action started writing to a table it did not write to on base, stopped writing to one
   * base wrote to, or wrote far more or fewer rows to it.
   */
  | "writes";

/** A significant difference of one action between base and branch. */
export interface BackendFinding {
  kind: BackendKind;
  /** "GET"; "" for database findings that belong to the whole action. */
  method: string;
  /** Path template: /api/projects/:id/tasks; "" for database findings. */
  path: string;
  /** Short human text in the portal's language, e.g. «array», «12 ms», «2 requests». */
  before: string;
  after: string;
  /** One line under the label: «response: array → object {items}», «DB queries 2 → 9». */
  detail: string;
  /**
   * The data requests of the action (method and path template, both versions, sorted) of
   * an N+1 finding and of a writes one — the database counts per action, so the item is the
   * action's, and the branch map leads it to the backend files that answer these requests. Absent
   * for the other kinds.
   */
  requests?: ActionRequest[];
  /**
   * What the branch did alone — at a page load, a request of a method and path template base never
   * made in the session (`before` — base's status to the same GET asked of it, or «no request»); a write of a step base
   * could not repeat. Absent — both versions did it.
   */
  only?: "branch";
  /**
   * With `only` on a request: base's status to the same GET asked of it (`before` says it in words). Absent — base was
   * not asked (not a GET without a body), or did not answer: the card decides by this, not by `before`'s words.
   */
  checked?: number;
  /** The item's own name in the list (a write of a step only the branch did: «Writes · answers +1 row»); absent — by kind. */
  label?: string;
  /**
   * Of an `api-shape`, the names of the fields base's answer had and the branch's has not («supplierName»);
   * absent — none was lost.
   */
  lost?: string[];
}

/** One request of an action by method and path template: GET /api/projects/:id/expenses. */
export interface ActionRequest {
  method: string;
  path: string;
}

/**
 * Tables, their columns and indexes of one database (schema "public" and other user schemas);
 * constraints, triggers, policies and row level security per table, enums, views,
 * sequences and functions. The constraint fields are optional: absent reads as empty.
 */
export interface SchemaInfo {
  tables: Record<
    string,
    {
      /** Column → type with nullability and default, e.g. «text not null default ''». */
      columns: Record<string, string>;
      /**
       * Index name → its definition (pg_indexes.indexdef without the name). An index that is a
       * constraint's own (PRIMARY KEY, UNIQUE, EXCLUDE) is listed under `constraints` instead.
       */
      indexes: Record<string, string>;
      /** Constraint name → pg_get_constraintdef: CHECK, FOREIGN KEY, UNIQUE, PRIMARY KEY, EXCLUDE. */
      constraints?: Record<string, string>;
      /** Names of the table's own triggers: whether one is there, not what it does. */
      triggers?: string[];
      /** Names of its row level security policies, likewise. */
      policies?: string[];
      /** Row level security is on. */
      rls?: boolean;
    }
  >;
  /** Enum type → its values in order: «'draft', 'approved', 'paid'». */
  enums?: Record<string, string>;
  /** View (and materialized view) → its definition. */
  views?: Record<string, string>;
  /** Sequence not owned by a column → «bigint start 1 increment 1 min 1 max …». */
  sequences?: Record<string, string>;
  /** Functions and procedures by signature: «touch()», «audit(integer)» — whether there, only. */
  functions?: string[];
}

export type SchemaObject =
  | "table"
  | "column"
  | "index"
  | "constraint"
  | "enum"
  | "view"
  | "sequence"
  | "trigger"
  | "function"
  | "policy"
  /** Row level security of a table: «added» — switched on, «removed» — off. */
  | "rls";

/** One schema change, one list item. */
export interface SchemaChange {
  /** «Task», «Task.dueDate», «Task_projectId_idx», «Task.Task_projectId_fkey», «Status». */
  object: string;
  what: SchemaObject;
  change: "added" | "removed" | "changed" | "renamed";
  /** «renamed» only (a column): the old name, in the form of `object` («Task.dueDate»). */
  from?: string;
  /** The old definition; for «renamed» there is one definition, in `after`. */
  before?: string;
  after?: string;
}
