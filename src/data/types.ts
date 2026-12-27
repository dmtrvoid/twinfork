// Contract of the data comparison (data): what each version showed and fetched (facts, kept per version and
// never pre-compared), and what comparing two versions finds — the chain of differing values,
// its root, the echo under it and the package for the agent. Owned by the main session: the
// agent, the proxy, the portal and feedback.md implement it and never change it.
// Pure data, shared by the agent (browser), the pair keeper (Node) and the portal.

import type { CutRows } from "../http-shape/answer-read.js";

export type { CutRows };

/** A JSON value with functions, elements and cycles left out and long parts cut. */
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

// ---------- facts of one version ----------

/** A place in the source as the version's dev server maps it (source maps applied). */
export interface SourceRef {
  /** As served: «/src/components/BudgetSummary.tsx»; for a file outside the web root, «/@fs/…». */
  file: string;
  /** 1-based. */
  line: number;
  column?: number;
  /** The function the place is in: «BudgetSummary», «fetchExpenses». */
  fn?: string;
  /** No source map led to the source: the line is of the file as the server sent it, not as it is written. */
  unmapped?: true;
}

/** One React component instance that draws part of the snapshot (a composite fiber). */
export interface CompFact {
  /** The nearest component above it (index in FrontFacts.comps); -1 — none. */
  parent: number;
  /** Display name; minified in a production build. */
  name: string;
  /** Its props: functions, elements and `children` left out, time and generated ids masked. */
  props: { [key: string]: Json };
  /** Where its own body is (a line inside it); null — no debug info (production build). */
  src: SourceRef | null;
}

/** A request this document made, and the code that made it. */
export interface RequestOrigin {
  method: string;
  /** Path without the query, as RequestFact.path. */
  path: string;
  /** Sorted masked query, as RequestFact.query. */
  query: string;
  /** Date.now() when it started. */
  t: number;
  /** The app's frames of the call, innermost first; dependencies and the agent left out. */
  stack: SourceRef[];
  /** A beacon: no answer the page reads, so base's second open can do without it. */
  beacon?: true;
}

/**
 * Requests a document made to another origin: they go past the version's proxy, Twinfork sees
 * neither what was asked nor what came back.
 */
export interface CrossOrigin {
  /** To this machine on another port («http://localhost:8080»): the app's own API, unobserved. */
  local: number;
  /** To other hosts: a third-party service (analytics, fonts) or an API elsewhere. */
  remote: number;
  /** The local origins asked, at most 5. */
  origins: string[];
}

/** Of one place in the code, the drawings told at most: a row of a long list is written once. */
export const MAX_PLACE_NODES = 50;

/** Where the JSX of elements on the page is written, and where on the page they are. */
export interface WrittenPlace {
  /** As served: «/src/components/X.tsx». */
  file: string;
  line: number;
  /** From 0; absent — the build does not tell it. */
  column?: number;
  /** The first snapshot node of each drawing of it, in page order (at most `MAX_PLACE_NODES`). */
  nodes: number[];
}

/** The components on the page whose file is not known: they wrote no element there. */
export interface Unplaced {
  /** Each name once; `byLibrary` — a library's code put it there. */
  names: Array<{ name: string; byLibrary?: true }>;
  /** These and `FrontFacts.comps` are all there is on the page; absent — some may be named by neither. */
  all?: true;
}

/** What the page's React tree says about one snapshot of one version. */
export interface FrontFacts {
  /** The snapshot it describes (Snapshot.seq of the same document). */
  seq: number;
  /** dev — sources known; prod — components without sources; none — no React on the page. */
  react: "dev" | "prod" | "none";
  comps: CompFact[];
  /** There were more components than are read. */
  cut?: true;
  /** Absent — an agent that did not look, or no tree to look in. */
  unplaced?: Unplaced;
  /** Per snapshot node (same index): its nearest component, -1 — none. */
  owner: number[];
  /** Where the elements seen are written; absent — not asked, or the build names no source. */
  places?: WrittenPlace[];
  /** Requests this document made so far, oldest first (at most the last 200). */
  requests: RequestOrigin[];
  /** Requests it made to other origins so far; absent — an agent that did not count them. */
  crossOrigin?: CrossOrigin;
  /**
   * Realtime channels and workers this document opened so far (WebSocket, EventSource, Worker,
   * SharedWorker): data that comes by them passes no wrapper of the agent and no log of the proxy.
   * Absent — an agent that did not count them.
   */
  channels?: number;
  /**
   * A Service Worker controls the document (`navigator.serviceWorker.controller`): an answer from
   * its cache looks like an ordinary request to the agent's wrappers and never reaches the proxy.
   * Absent — an agent that did not look.
   */
  serviceWorker?: boolean;
}

/**
 * Why an answer with a body has no value: not JSON, larger than the proxy reads (1 MB), or read
 * but not kept (the observer keeps the values of the last answers only).
 */
export type NoValue = "not-json" | "too-large" | "unread";

/** One request a version's proxy passed, with what was asked and what came back. */
export interface RequestFact {
  /** Date.now() when it reached the proxy. */
  t0: number;
  method: string;
  /** Path without the query. */
  path: string;
  /** Parameters sorted by name, values masked: «a=0&a=1&b=2»; "" — none. */
  query: string;
  /** Request body as canonical JSON (sorted keys, masked); raw text if not JSON; null — none. */
  body: string | null;
  status: number;
  /** The JSON response, masked and cut; undefined — see `noValue`, or an empty answer (204). */
  value?: Json;
  /** Why the answer had a body and no value: Twinfork does not know what it said. */
  noValue?: NoValue;
  /**
   * Places of the value base answers differently to this very request (noise): given next to the answer, not cut out
   * of it — the comparison reads the two
   * versions without them and says of a value on screen that is one «base answers differently each
   * time». The same for both versions' facts of one request; absent — none known.
   */
  noise?: NoisePlace[];
  /**
   * This request reads a table the versions'
   * databases differ on by a write in one version only since they last got their data anew, and this answer began after
   * that write — an answer that differs is no proof of the server's doing. The keeper's word
   * (src/backend/tables.ts); absent — no such table, or what the request reads is not known.
   */
  after?: WrittenIn;
  /**
   * The keeper's number of the answer, in the order answers came (src/backend/observer.ts): the
   * reader's cursor (`RequestWindows.after`). Absent — read without a cursor.
   */
  seq?: number;
  /**
   * Of a write: how many times the document sent it and it went through (`isSentWrite`) — the store's count
   * (`FactStore.get`); the fact itself is the latest answer. Absent — not a write that went through, or not from the store.
   */
  sent?: number;
}

/** A write that stayed in one version's database (`RequestFact.after`). */
export interface WrittenIn {
  /** The version it was done in. */
  side: "base" | "branch";
  /**
   * The step as the list says it: «click “Archive project”» (compare/steps.ts `describeStep`) — done in that version
   * only; or, a step repeated in both that wrote there only, the write as its item says it: «write to expenses»
   * (`DB_WORDS.write`).
   */
  step: string;
}

/** One place of an answer's value that is noise (src/http-shape/noise.ts notation: «visitors», «[].hits»). */
export interface NoisePlace {
  place: string;
  /**
   * What base answered there first and when asked the same again (src/backend/noise.ts); absent —
   * not two scalars (a field one answer lacked), or only marked by a person.
   */
  seen?: readonly [Json, Json];
  /** A person marked it «always differs — don't compare» for the project (`.twinfork/noise.json`). */
  marked?: true;
  /**
   * A person chose «Compare it» for a value the server makes anew (`.twinfork/noise.json`): the place is compared,
   * and Twinfork does not call it noise by itself (src/data/server-made.ts). Never a place of noise of its own.
   */
  compare?: true;
}

/**
 * A field of a request's answer as the list «Noisy fields» and `.twinfork/noise.json` name it: the
 * method and path template («GET /api/stats») and the place in the answer («visitors»).
 */
export interface NoisyField {
  request: string;
  field: string;
  /** «Compare it»: the person keeps comparing a field the server makes anew; absent — «always differs». */
  compare?: true;
}

/** What «Noisy fields · this project» lists: marked by the person, and found by base's second asks. */
export interface NoisyFields {
  marked: NoisyField[];
  found: NoisyField[];
}

/** Everything known about one version's current document. */
export interface SideFacts {
  /** React facts of its newest snapshot; null — none yet. */
  front: FrontFacts | null;
  /** Data requests the document made: the latest answer per method, path and query. */
  requests: RequestFact[];
  /**
   * When each action both versions performed began in this version (Date.now()), oldest
   * first — the same actions in the same order as in the other version's facts. They cut time into
   * windows: two versions' answers are compared only when they come from one window. Absent — none.
   */
  actions?: number[];
  /**
   * When the page of these facts began in its document (Date.now(), as a request's `t0`), if not
   * with the document: an in-app navigation led to it. A request that started earlier is an earlier
   * page's of the same document — what this page shows may still come from its answer (a tab, a
   * cache), but this page did not ask it. Absent — every request is the page's.
   */
  pageFrom?: number;
}

// ---------- what comparing two versions finds ----------

/**
 * Where the value broke. front — the server sent the same, the number changed on the screen; or
 *  one version asked the server again after an action and the other did not; backend —
 * the same request, another answer at the same moment; input — the versions asked the server
 * different things (other parameters or body); unknown — the number changed on the screen, but what
 * the server sent was not seen (requests not read, answers not readable, an API on another port):
 * no stretch is named; noise — the value
 * on screen is one base answers differently to the same request itself (a counter, a random number):
 * neither version's doing.
 */
export type Verdict = "front" | "backend" | "input" | "unknown" | "noise" | "file";

/** A stretch of the way «Request → Server response → Screen». */
export type Leg = "request" | "response" | "screen";

/** One value in both versions, in short text: «spentCents», «392424», «344424». */
export interface ValuePair {
  what: string;
  base: string;
  branch: string;
}

/** A place in the code of the branch. */
export interface CodeRef {
  /**
   * Repo-relative path in the branch («apps/web/src/…»); as served while the page's app is not
   * known (data/locate.ts).
   */
  file: string;
  /** 1-based line in the branch file; `endLine` — the last one of a range. */
  line: number;
  endLine?: number;
  /** Component or function: «BudgetSummary», «convert». */
  name?: string;
}

/** What one stretch of the way «Request → Server response → Screen» holds for a root. */
export interface LegFacts {
  /**
   * same — matched in both versions; differs — the value broke here; follows — it differs only
   * because a stretch before it broke (another answer to another request, the screen's echo);
   * unknown — whether it broke here is not known: the stretch was not seen (a request, an
   * answer), or it is the screen and a stretch before it was not seen; varies — the server response
   * only: base answers this place differently each time by itself (a noise root).
   */
  state: "same" | "differs" | "follows" | "unknown" | "varies";
  /** What it held in both versions: the requests asked, the answer's values, the screen's numbers. */
  facts: ValuePair[];
  /**
   * The server response only: its list was cut at the masking limit — «compared: first 100 of N
   * rows». Absent — read in full, or cut
   * where it is not a list.
   */
  cutRows?: CutRows;
}

/** One link of the chain, from the request down to the screen. */
export interface ChainLink {
  kind: "request" | "component" | "screen";
  /** «GET /api/projects/proj-website/expenses», «BudgetSummary», «Spent». */
  name: string;
  code: CodeRef | null;
  /**
   * same — matched in both versions; root — the first link whose input matched and output did not;
   * echo — below the root; new-answer — a request of a root drawn from the screen (an unknown one)
   * asked the same and answered differently: neither the root (not known) nor its echo.
   */
  role: "same" | "root" | "echo" | "new-answer";
  /** What came in and what went out, both versions; empty — nothing worth saying. */
  input: ValuePair[];
  output: ValuePair[];
  /** One line of words: «same request · same response». */
  note?: string;
}

/** An element on screen that changed because of a root. */
export interface EchoRef {
  /** Page (path + search) it was seen on. */
  page: string;
  /** «VAT», «Bar and percent», «Website · Spent». */
  label: string;
  /** What the screen showed in each version. */
  value: ValuePair;
  /** The element's anchor keys «side␟anchor key» (as ElementEntry.keys): its marks follow them. */
  keys: string[];
  /**
   * This is the element the root's number sits on, on its page (the headline element there): the
   * item names itself by it when the screen stands on that page (`headOn`, ./head.ts). Set by the
   * list as it puts the page's findings; absent — an echo like the others, or a page not visited.
   */
  head?: true;
}

/**
 * The request of a request's root as both versions
 * asked it, and its answer row by row — for the band «Data».
 */
export interface AnswerTable {
  /** «GET» and the path with its query in each version: «/api/projects/proj-website/expenses?status=approved». */
  asked: ValuePair;
  /** The field the rows are of («spentCents»); absent — the rows themselves: which rows each version got (an input root). */
  field?: string;
  /** One per row of the answer, named by it («Website»): the field's value in each version — the same ones too. */
  rows: ValuePair[];
  /** Rows not kept past the limit. */
  more?: number;
  /** An input root: how many rows each version's answer had (all of them, not only the rows kept). */
  counts?: { base: number; branch: number };
}

/** One root and everything that grew from it: the list item and the package for the agent. */
export interface DataRoot {
  /**
   * Stable across visits and rounds — a place in the code or a request and a path in its answer:
   * `code␟<file>␟<name>`, `api␟<METHOD> <resource>␟<field>`, `input␟<METHOD> <template>␟<param>`,
   * `noise␟<METHOD> <template>␟<place>`.
   * Two branches that both move one key are a conflict.
   */
  key: string;
  verdict: Verdict;
  /**
   * The stretch where the value broke (front → screen, backend → response, input → request; a front
   * root of a request one version did not ask again → request); null — unknown: Twinfork
   * did not see enough to name one.
   */
  leg: Leg | null;
  /** The three stretches of the way, each with its state and facts: the strip and the package read it. */
  path: Record<Leg, LegFacts>;
  /** One sentence without code, for a person who did not read the code. */
  sentence: string;
  /**
   * Why the verdict is unknown (`unknown` only): «the page's requests are not visible: API on another port
   * (3 requests) — backend not observed», «server response not read: GET /api/x — over the limit».
   */
  noEvidence?: string;
  /**
   * `unknown` because the answer reads a table that a step done in one version only wrote to:
   * the response was seen, it came from another database. The step and the version it was done in; absent — any
   * other reason (`noEvidence` alone).
   */
  writtenIn?: WrittenIn;
  /**
   * The verdict rests on a request whose answer was tied to the screen by its numbers alone, not by
   * the field's name (a «telling» value under another name): probable, said with a caveat
   * («Probably backend · matched by value, not by field name»).
   * Absent — tied by the name, by the code that asked, or by nothing on screen.
   */
  byValue?: boolean;
  /**
   * A front root under a request of its chain asked the same and answered differently —
   * the branch changed the root's own file, so the verdict stands, probable («Probably frontend»): the request and its
   * fields that changed, each an item of its own. Absent — no such request, or the verdict is not front.
   */
  answeredAbove?: { request: string; fields: string[] };
  /** The root's request and its answer row by row (backend, input); absent — a root of the screen. */
  table?: AnswerTable;
  /** The headline: «Spent», «GET /api/projects · spentCents», «List “Expenses”». */
  label: string;
  /** The headline's numbers in both versions (several entities: Website, Mobile app …). */
  values: ValuePair[];
  /** Where in the code; null — see `noCode`. */
  code: CodeRef | null;
  /** Why there is no place in code: «no code location: React has no debug sources (production build)». */
  noCode?: string;
  /**
   * The request it is about (backend and input): `path` — its template («/api/projects/:id»),
   * `resource` — the template without a trailing «/:id» (a backend key names the resource).
   */
  request?: { method: string; path: string; resource: string; field?: string; param?: string };
  /** The headline element's anchor keys («side␟anchor key»), when it is on screen. */
  keys?: string[];
  chain: ChainLink[];
  /** Echo on screen, every page it was seen on. */
  echo: EchoRef[];
  /**
   * A noise root's field (verdict `noise`): which request and place, what base answered there twice
   * (the evidence), and whether a person marked it «always differs — don't compare» — then it is
   * not listed.
   */
  noise?: NoisyField & {
    seen?: { first: string; again: string };
    marked?: true;
    /**
     * The server made the value anew — the same request, nothing else of the answer and nothing of the server differs
     * (src/data/server-made.ts): not listed, said in a quiet block with «Compare it».
     */
    minted?: true;
  };
  /**
   * Of a request's root (input, backend): the fields that differ, which a person may mark «always differs — don't compare».
   * `random` — the values read as made up anew on each open (a token, a room's code). Absent — nothing to mark.
   */
  markable?: { fields: NoisyField[]; random?: true };
  /**
   * Base, opened once more, said another value at each element that grows from the root. Not a verdict: the branch may have
   * changed how such a value is made.
   */
  itself?: true;
  /**
   * Base's other open is still to say whether the value is another one each time. Kept when the person leaves before it did:
   * nothing is told of the value until a page that has it is on screen long enough.
   */
  judging?: true;
  /**
   * The data files the branch changed whose values the echo moves with (src/data/file-root.ts), and how
   * many echo items each top-level key of them moves («rfi 15 · sizes 8 · todo 4»); a key not told apart is not listed.
   */
  file?: { paths: string[]; keys: Record<string, number> };
}
