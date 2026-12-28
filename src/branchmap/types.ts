// The branch map: every changed file of the branch, where it shows (pages by route and by what
// the pages loaded) and what the person has seen of it. Pure data: the pair keeper computes it,
// the portal draws the «Branch» tab from it.

import type { PartRead } from "../http-shape/answer-read.js";
import type { EditAt, Unshown } from "../review/types.js";
import type { RoundCode } from "../round/touched.js";
import type { MapEdit } from "./edits-seen.js";

/** Where a file's edit stands (`EditAt`, review/types.ts — the review keeps it on its file subjects). */
export type { EditAt, MapEdit, RoundCode, Unshown };

/** One changed file of `git diff base branch`. */
export interface DiffFile {
  /** Repo-relative path in the branch (the old one for a deleted file). */
  path: string;
  status: "added" | "modified" | "deleted" | "renamed";
  /** The old path of a rename. */
  from?: string;
  added: number;
  removed: number;
  /**
   * Lines of the branch version the change touched (start is 1-based; a pure deletion has lines 0).
   * `scope` — the function or component the hunk is in («convert», «BudgetSummary»).
   */
  hunks: Array<{ start: number; lines: number; scope?: string }>;
  /** Added lines with their numbers in the branch file, trimmed (at most 400). */
  addedLines?: Array<{ line: number; text: string }>;
  /** Removed lines, trimmed, with the number of the branch's line each stood before (at most 400). */
  removedLines?: Array<{ line: number; text: string }>;
  /** Text of added and removed lines, trimmed and non-empty: what a list item can be matched by. */
  plus: string[];
  minus: string[];
}

export type Layer = "web" | "backend" | "schema" | "other";

/**
 * What a file's changed lines touch, read from the diff
 * (edit-touches.ts). `nothing` — comments, whitespace, the order of imports, types: holds nothing. `masked` — a moment
 * a few seconds off, taken as one; `style` — how it looks; `code` — no words for the screen: the comparison cannot see these, the file holds
 * until the person looks. `text` — words for the screen no item came of: they show after an action.
 */
export type EditTouches = "nothing" | "masked" | "style" | "text" | "code";

/**
 * The routes of a server's pages a
 * module the handlers use is used by (`routes`, templates), those with a page open in both versions (`open`), and whether
 * they are every page of the server (`every`). Seen only when all are open, or the person accepts it. `pages` — a module several pages of a site use the same way — `pages`, every page template of it: a link
 * on screen is the next page's when that route serves it (`/projects/new` is none of `/projects/:id`).
 */
export interface ServedBy {
  routes: string[];
  open: string[];
  every: boolean;
  pages?: string[];
}

/** Why a file of a server's page is seen with no item of its own — the route that showed it. */
export type SeenBy =
  /** A view template the route renders by name (`res.render “authors”`), or one drawn into it (`include`). */
  | { kind: "view"; route: string; call: string; name: string }
  /**
   * The file the routes are defined in, its changes in their handlers: the page routes open in both (`routes`), and — after
   * the recheck — the routes no page opens by address («POST /notes»), each requested in both versions (`requests`).
   */
  | { kind: "handler"; routes: string[]; requests?: string[]; outside?: true }
  /** A module the handlers use, every route of it open. */
  | { kind: "shared"; routes: string[]; every: boolean }
  /**
   * An API file of a backend service: the endpoints its change is in, each requested in both versions on a page open in
   * both (`pages`).
   */
  | { kind: "endpoint"; endpoints: string[]; pages: string[] };

export type FileGroup =
  /**
   * No visited page shows it yet; `open` — an address of a page that would. `served` — a module the
   * handlers of a server's pages use, some of them open maybe: `open` is the next one to open.
   */
  | {
      group: "unseen";
      open: string | null;
      template: string | null;
      served?: ServedBy;
      /**
       * After the recheck: a server file changed in handlers of routes no page opens by address — those routes («POST
       * /notes») and the ones whose request was heard in both versions (`done`). `outside` — the edit is outside the handlers
       * too (code every route may use): `endpoints` are every route of the file («GET /» a page open in both counts as done),
       * `changed` those whose handlers changed.
       */
      requests?: { endpoints: string[]; done: string[]; changed?: string[]; outside?: true };
    }
  /**
   * Pages that show it were visited, and no list item came of it there: its change is likely behind an action — or in
   * a component the pages load without drawing it, in a module that draws nothing, or in a passing state (below).
   * `drawn` — for a component, whether the documents of those pages drew it (false: loaded, not
   * drawn — it is in another state of the page); absent — not known (no React facts, not a component).
   * `module` — the file draws no element (a module of functions or data, its
   * change outside any component, `moduleOfCode` in link.ts): «loaded with nothing differing» proves nothing of it.
   * `passing` — drawn (`drawn: true`), but only
   * in passing states of those pages (a hover), which no snapshot of a state a route reaches has: it waits.
   * `touches` — what its lines touch; absent — a map saved before. `change` — what differs in the
   * first line replaced («12:30 → 12:31»). A file of no page with `touches: "nothing"` is here too, `on` empty: it is
   * no «unlinked», there is nothing to judge.
   * `inPart` — of those pages, the ones compared in part; it holds the merge.
   */
  | {
      group: "behind-action";
      on: string[];
      lines: string | null;
      hint: string | null;
      drawn?: boolean;
      module?: true;
      passing?: true;
      touches?: EditTouches;
      change?: { from: string; to: string };
      inPart?: string[];
      /** Where its edit stands (`EditAt`); absent — not told. */
      place?: EditAt;
    }
  /**
   * It gave list items. `inPart`: as above, of the pages it is on: what was compared there says nothing of the rest.
   * `by` — no item of its own: a file of a server's page, seen by the route open in both versions.
   * `place` — of such a file only (an item of its own showed the edit of the rest): where its edit stands.
   * `unshown` — of a file its items showed (no `by`), the runs of changed lines none of them
   * shows (unshown.ts); absent — every line is shown.
   */
  | { group: "seen"; inPart?: string[]; by?: SeenBy; place?: EditAt; unshown?: Unshown[] }
  /**
   * Backend or database: judged by the API and schema items. `unshown` — the runs of its changed lines
   * that took a field out of an answer a file of the web code still reads (still-read.ts); absent — none known.
   */
  | { group: "backend"; unshown?: Unshown[] }
  /**
   * Neither a page nor the API (config, a shared module nobody's page imports). `endpoints` — a
   * backend file's endpoints its change is in («GET /api/books», every one of them when the change is in none) that no
   * page open in both versions requested in both yet; `open` — a page known to have requested one of them. `cutAnswers` — those
   * requested in both on `page`, whose answer was not read in full: what was left of it nobody compared.
   */
  | {
      group: "unlinked";
      endpoints?: string[];
      open?: string;
      cutAnswers?: Array<{ endpoint: string; page: string } & PartRead>;
    };

/** «2 UPDATE» of a migration; `more` — it is longer than the diff keeps, there may be others. */
export interface RowChange {
  word: string;
  n: number;
  more?: true;
}

/**
 * How a page drew a component or an element: `kept` — on a page the versions were compared on; `alone` — on a screen only the
 * branch reaches (the person went on from something it added): nothing there was compared; `passing` — only while something was
 * hovered, or on a page too different to compare.
 */
export type HowDrawn = "kept" | "alone" | "passing";

export interface MapFile extends Omit<DiffFile, "plus" | "minus"> {
  layer: Layer;
  /** Config service it lives in. */
  service?: string;
  /** Route templates the import graph leads to; a layout's is «/prefix/*». */
  routes: string[];
  /**
   * The only addresses whose requests run what the branch changed in a server file: it answers by where it stands (a Next
   * `route.ts`, `pages/api/…`), or every changed line is in a handler of its own. Absent — not known: any request may.
   */
  answers?: string[];
  /** Above every route (app shell, root layout, entry): shows on any page. */
  everywhere: boolean;
  /** Visited addresses whose documents loaded it. */
  loadedOn: string[];
  /**
   * A front file only — the files of the branch (changed or not) whose imports reach it,
   * each with the number of imports on the way (1 — imports it itself); the nearest first, at most
   * `MAX_REACHED_BY` (link.ts). The component a value broke in reaches the changed file it calls.
   */
  reachedBy?: Record<string, number>;
  /**
   * Of a file pages open in both versions show: the components of it their documents drew (`Components.ids`), by name —
   * how (`HowDrawn`). `""` — one of its components, which one is not known. {} — none of them was
   * drawn; absent — no page said what it drew.
   */
  drew?: Record<string, HowDrawn>;
  /**
   * Of the same pages, the components of it that ran on none of them: each page told all it drew, and they are not among it.
   * Absent — none is known to be so.
   */
  absent?: string[];
  /** Of the same pages, the elements of the file they drew, each version's by its own text (`elementKey`, edit-ran.ts); absent — none told. */
  elements?: Record<string, HowDrawn>;
  /** List entries (uids) it gave. */
  entries: string[];
  /**
   * Of those, the entries whose own text is in this file's changed lines; the rest are credited
   * by their page alone. None for a text change — its new text is in no line: a computed value.
   */
  said: string[];
  /** API and schema entries (uids) of a backend file. */
  backend: string[];
  /**
   * The data items whose Root cause — the place the value broke — is in
   * this file (`root.code.file`). Such a file has an item whatever its layer; absent — none.
   */
  roots?: string[];
  /**
   * The `api-shape` items whose endpoint this front file's changed lines call — it adapted to the
   * new shape of the answer, and is judged through that item. Absent — none.
   */
  adapts?: string[];
  /** A migration that changes rows already in the database, by its statements (row-changes.ts); absent — it does not. */
  rowChanges?: RowChange[];
  /**
   * A web file that waits for a person's look by its place (not checked yet, behind an action, may not have run, linked to
   * nothing): the runs of its changed lines the screen cannot prove (`Unshown.beyond`: a timer, touch, a browser — beyond.ts).
   * A file its items showed has them on its rows instead (`FileGroup.unshown`). Absent — none known.
   */
  beyond?: Unshown[];
  at: FileGroup;
}

export interface BranchMap {
  files: MapFile[];
  /**
   * Visited addresses whose documents reported the files they loaded, a source of the app among them — where a file
   * missing from `loadedOn` did not load, rather than was not asked about or not recognised (a production build
   * without source maps names no source). Each as the page of the app whose document it was
   * (`pageKey`, link.ts: `play␟/`; a plain address — any app).
   */
  reported?: string[];
  /**
   * The other visited addresses (`pageKey`): reached inside the app with nothing new to load, or none of the files
   * loaded there is known to be a source of the app — viewed, though not `reported`.
   * With `reported`, the pages viewed: the panel says which pages of the config's `routes` nobody opened yet. Absent — none.
   */
  shown?: string[];
  /**
   * The pair's web apps (the services that serve pages) → their folders (`pagesFolder`):
   * which app a file of the repo is code of — a file of another app is not this page's.
   */
  apps?: Record<string, string>;
  /**
   * The «Round N» tab: what this round's code touched of the review's items — from round 2, while the map is
   * of the round's commit. Absent — round 1, or the round's diff could not be read.
   */
  round?: RoundCode;
  /**
   * The branch's diff as edits, one per cause in the code (edits.ts), known before any page is opened. No screen reads
   * them yet. Absent — git could not say.
   */
  edits?: MapEdit[];
  /**
   * Items (uids) no edit of the branch explains: the value changes by itself, or Twinfork is wrong. Absent — none.
   */
  loose?: string[];
  /**
   * The keeper's name of this content (a digest, so the same across keepers): a screen that has
   * this revision has nothing new to read in the map.
   */
  revision?: string;
  /**
   * The lockfiles the branch changed — not files of the map (nothing on a page shows one), but the screen
   * says «package-lock.json — 391 lines, not shown». Absent — none.
   */
  lockfiles?: Array<{ path: string; added: number; removed: number }>;
  /**
   * The tests and docs the branch changed — not files of the map either, but the screen says how many and names them
   * («3 tests, 1 doc not shown»), so a task that asks for a test is not read as «none». Absent — none.
   */
  unshown?: Array<{
    path: string;
    kind: "test" | "doc";
    added: number;
    removed: number;
    gone?: true;
  }>;
}
