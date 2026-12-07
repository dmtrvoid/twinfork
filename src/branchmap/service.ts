// The branch map of each pair, kept by the pair keeper: the changed files of the branch, the
// import graph and routes of the branch version (cached by commit and web folders once the pair is
// up), the files each visited page loaded and the files of the components it drew (reported by the
// compare screen, kept on disk across reloads), and the review's entries.
// Recomputed when any of them changes; the files become review items of their own («Branch»).
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { branchStatePath } from "../branch-state.js";
import type { Entry } from "../compare/list.js";
import type { Config } from "../config/schema.js";
import { writeAtomic } from "../fs-atomic.js";
import { git } from "../git/index.js";
import type { AnswerRead, PartRead } from "../http-shape/answer-read.js";
import { hash } from "../review/signature.js";
import type { ReviewStore } from "../review/store.js";
import { isEntry } from "../review/subject.js";
import type { FileSubject, ReviewFile } from "../review/types.js";
import { type RoundFile, touchedBy } from "../round/touched.js";
import { PAGE_QUIET_MS, RESNAP_MAX_MS } from "../text/rules.js";
import type { Pair, Side } from "../types.js";
import {
  changedFiles,
  type DiffFile,
  type LockfileChange,
  readDiff,
  serviceDirs,
  type UnshownChange,
} from "./diff.js";
import { editAt } from "./edit-at.js";
import { UNREAD, type Versions } from "./edit-touches.js";
import { exportsTouched } from "./export-uses.js";
import { fileSubjectOf } from "./file-subject.js";
import { buildGraph, type ImportGraph } from "./graph.js";
import { lineFactsOf } from "./line-facts.js";
import { clientCallPattern, filesOfEntries, type LinkVersion, linkFiles, pageKey } from "./link.js";
import { ModuleMapper } from "./modules.js";
import { roundFileOf, touchItemsOf } from "./round.js";
import { type Endpoint, endpointsOf, endpointsUsing, findRoutes } from "./routes.js";
import { versionsAt } from "./runs-as.js";
import { withScopes } from "./scopes.js";
import { readsField, withStillRead } from "./still-read.js";
import type { BranchMap, EditAt, MapFile, RoundCode } from "./types.js";
import { type LineFacts, withBeyond, withUnshown } from "./unshown.js";

/** The file's changed lines against base, hashed: an accept of the file holds while they do. */
const digestOf = (d: DiffFile | undefined): string | undefined =>
  d && hash(`${d.plus.join("\n")}\0${d.minus.join("\n")}`);

/** The changed files between two commits, and those of JS and TS as they run. */
interface Diff {
  key: string;
  files: DiffFile[];
  /** The lockfiles the branch changed (left out of `files`). */
  lockfiles: LockfileChange[];
  /** The tests and docs the branch changed (left out of `files`). */
  unshown: UnshownChange[];
  ran: ReadonlyMap<string, Versions>;
  /** A file of it was not read: it holds till then (Date.now()), and is read again after. */
  until?: number;
  /** Where each file's edit stands (`editAt`), read once per diff as the map first asks. */
  places?: Map<string, EditAt | null>;
  /** What each credited file's changed lines are (`lineFactsOf`), read once per diff as the map first asks. */
  lines?: Map<string, LineFacts>;
}

/**
 * How long a diff with a file git could not read stands before it is read again — about a tick of
 * the keeper's liveness (30 s), so a git that failed under load is asked again soon, but not at every word of the pair.
 */
export const UNREAD_RETRY_MS = 30_000;

/** The times of diverged versions kept — older ones no window of a page reaches any more. */
const PARTED_KEPT = 50;

/** The versions are diverged now (an interval with no end). */
const partedNow = (s: { parted: ReadonlyArray<{ from: number; to?: number }> }) =>
  s.parted.at(-1)?.to === undefined && s.parted.length > 0;

/** [from, to) less the times the versions were diverged: the windows left, in order. */
export function outside(
  parted: ReadonlyArray<{ from: number; to?: number }>,
  from: number,
  to: number,
): Array<[number, number]> {
  let left: Array<[number, number]> = [[from, to]];
  for (const p of parted) {
    const end = p.to ?? Number.POSITIVE_INFINITY;
    left = left.flatMap(([a, b]): Array<[number, number]> => {
      if (end <= a || p.from >= b) return [[a, b]];
      return [
        ...(p.from > a ? [[a, p.from] as [number, number]] : []),
        ...(end < b ? [[end, b] as [number, number]] : []),
      ];
    });
  }
  return left;
}

/** The place of a file's edit, parsed once per diff (the diff is kept per `base..branch`). */
function placeIn(diff: Diff, path: string, readFile: (p: string) => string | null): EditAt | null {
  diff.places ??= new Map();
  const had = diff.places.get(path);
  if (had !== undefined) return had;
  const f = diff.files.find((d) => d.path === path);
  const text = f && f.status !== "deleted" ? readFile(path) : null;
  const at = f && text !== null ? editAt(text, f) : null;
  diff.places.set(path, at);
  return at;
}

/**
 * The facts of a credited file's changed lines, read once per diff; its callers are the files that import it
 * (`reachedBy`, the nearest).
 */
function linesIn(diff: Diff, f: MapFile, readFile: (p: string) => string | null): LineFacts {
  diff.lines ??= new Map();
  const had = diff.lines.get(f.path);
  if (had) return had;
  const d = diff.files.find((x) => x.path === f.path) ?? { ...f, plus: [], minus: [] };
  let read: string[] | undefined;
  const callers = () =>
    (read ??= Object.entries(f.reachedBy ?? {}).flatMap(([p, n]) =>
      n === 1 ? (readFile(p) ?? []) : [],
    ));
  const facts = lineFactsOf(d, d.status === "deleted" ? null : readFile(f.path), callers);
  diff.lines.set(f.path, facts);
  return facts;
}

/** A map of page → files as the state file keeps it: the files of each page sorted, the pages as they stand. */
const sortedSets = (map: ReadonlyMap<string, ReadonlySet<string>>): Record<string, string[]> =>
  Object.fromEntries([...map].map(([p, fs]) => [p, [...fs].sort()]));

/** A map's pages by name — `drawn` and `passing` are written so (`loaded` keeps the order the pages were first heard in). */
const byPage = (map: ReadonlyMap<string, ReadonlySet<string>>) =>
  new Map([...map].sort(([a], [b]) => a.localeCompare(b)));

export interface BranchMapDeps {
  /** Main checkout of the reviewed repo. */
  root: string;
  config(): Config;
  /**
   * Services of the pair that serve pages: they answer text/html on «/», or — while «/» is silent
   * (a first compile) — their folder has a web app's sign (ProxyRegistry.webServices).
   */
  webServices(pair: Pair): Promise<string[]>;
  /**
   * Of `paths`, those a proxy of this version served (of `app`; without it — of any web app): a
   * report comes from the frame, where the branch's own code can name any file.
   */
  served(pair: Pair, side: Side, app: string | undefined, paths: string[]): string[];
  reviewOf(pair: Pair): Promise<ReviewStore>;
  broadcast(event: string, data: unknown): void;
  /**
   * The data requests a version made that started in [from, to) (the pair's observer,
   * `PairObserver.requestsBetween`), `answer` — how much of the answer was read (absent: all); absent — none known.
   */
  requestsSeen?(
    pair: Pair,
    side: Side,
    from: number,
    to: number,
  ): Array<{ method: string; path: string; answer?: AnswerRead }>;
  /** When a version next asked for a document after `t` (`PairObserver.documentAfter`); undefined — not known. */
  documentAfter?(pair: Pair, side: Side, t: number): number | undefined;
}

/** How many page reports of a version are kept to tie requests to pages by time. */
const REPORTS_KEPT = 500;

/**
 * How long before its report a page reached inside the app (no document of its own) began — the agent
 * reports it with its first snapshot, once the DOM was quiet (PAGE_QUIET_MS) and at the latest RESNAP_MAX_MS after it
 * changed; the page's own requests start as it is drawn.
 */
export const FIRST_SNAPSHOT_MS = RESNAP_MAX_MS + PAGE_QUIET_MS;

/**
 * What is computed for a pair is kept only while it is up: before that its worktree may not be
 * there yet, or still on the old commit, and its servers not answering.
 */
const settled = (pair: Pair) => pair.status === "ready";

interface Inputs {
  /** Service → its folder (config `cwd`). */
  services: Record<string, string>;
  /** The services that serve pages now, and their folders. */
  web: string[];
  webDirs: string[];
  /** All of it with the commits: a map computed from other inputs is not this one. */
  key: string;
}

/** An answer not read in full, on the branch commit `sha`; `none` — none at all (given up, cut off on its way) so far. */
interface HeardInPart extends PartRead {
  sha: string;
  none?: true;
}

interface PairState {
  pair: Pair;
  /** Visited page (`pageKey`: the address in the app that showed it) → files loaded there, both versions. */
  loaded: Map<string, Set<string>>;
  /** Pages (`pageKey`) shown inside the app with nothing new loaded (linkFiles' `shown`). */
  shown: Set<string>;
  /** Visited page (`pageKey`) → the files of the components its documents drew there (linkFiles' `drawn`). */
  drawn: Map<string, Set<string>>;
  /**
   * Of those, the files drawn there only in passing snapshots so far (linkFiles'
   * `passing`, a hover). A map saved before it has none: what it drew was kept.
   */
  passing: Map<string, Set<string>>;
  /** File → its `digest` when it was last seen through its items (kept on disk: a new round compares with it). */
  viewed: Map<string, string>;
  /** The pages (`pageKey`) visited on the branch commit `sha` — only in memory: a new round starts it anew. */
  fresh?: { sha: string; pages: Set<string> };
  /** Pages (`pageKey`) only one version has reported so far, and which — only in memory. */
  oneSided: Map<string, Side>;
  /**
   * Only in memory: each version's page reports in order (`pageKey`, when) — a page's
   * time on screen runs from its report (or the document it began with) to the version's next report or document.
   */
  reports: Record<Side, Array<{ key: string; at: number }>>;
  /** How many of those were read for requests already. */
  heardUpTo: Record<Side, number>;
  /**
   * The times the versions were diverged (the screen says when it
   * starts and ends, `parted`) — only in memory. What a page loaded and requested then is no page seen: two different states.
   */
  parted: Array<{ from: number; to?: number }>;
  /** Page (`pageKey`) → the data requests each version made while it was on screen («GET /api/books/42»), so far. */
  requested: Map<string, Record<Side, Set<string>>>;
  /** Of those, the ones whose answers there were not read in full — and on which commit of the branch. */
  partly: Map<string, Record<Side, Map<string, HeardInPart>>>;
  /** The endpoints of a backend file at a commit (`sha␟path`), read once. */
  endpoints: Map<string, Endpoint[]>;
  /** The first file of the web code that reads a field and calls an endpoint, by the commit and both (still-read.ts). */
  readers: Map<string, { file: string; line: number } | null>;
  /** The exports an edit can be run through, by the pair's commits and the file. */
  touched: Map<string, string[] | null>;
  /** After the recheck: the import graph of the backend services at a commit (`sha␟folders`), built when first asked. */
  backendGraphs: Map<string, ImportGraph>;
  mappers: Map<string, ModuleMapper>;
  /** `ran` — the changed JS and TS files as they run, read from the diff's commits. */
  diff?: Diff;
  /** The round's diff by its commits («since..sha»); null — it could not be read (a commit gone). */
  roundDiff?: { key: string; value: { files: RoundFile[]; commits: number } | null };
  versions: Map<string, LinkVersion>;
  /**
   * The last map, by the inputs it was computed from (`Inputs.key`). `written` — it went into the review (a write, not
   * a read: a read's map answers no write). `until` — a map with a file git could not read holds till then
   * (UNREAD_RETRY_MS), and is computed anew after.
   */
  map?: { key: string; map: BranchMap; written: boolean; until?: number };
  /** The `base..sha` whose unread files the journal has told already: once each. */
  unreadSaid?: string;
  /** The keeper is writing the map into the review now: what that changes is no reason to compute it again. */
  writing?: boolean;
  timer?: NodeJS.Timeout;
  /** The last update given to the review, to never feed a change back into itself. */
  applied?: string;
  unsubscribe?: () => void;
}

export class BranchMaps {
  private pairs = new Map<string, PairState>();

  constructor(private deps: BranchMapDeps) {}

  private file(pair: Pair) {
    return branchStatePath(this.deps.root, "branchmap", pair.branch, ".json");
  }

  private async stateOf(pair: Pair): Promise<PairState> {
    let s = this.pairs.get(pair.hash);
    if (s) {
      s.pair = pair;
      return s;
    }
    s = {
      pair,
      loaded: new Map(),
      shown: new Set(),
      drawn: new Map(),
      passing: new Map(),
      viewed: new Map(),
      oneSided: new Map(),
      parted: [],
      reports: { base: [], branch: [] },
      heardUpTo: { base: 0, branch: 0 },
      requested: new Map(),
      partly: new Map(),
      endpoints: new Map(),
      readers: new Map(),
      touched: new Map(),
      backendGraphs: new Map(),
      mappers: new Map(),
      versions: new Map(),
    };
    try {
      const saved = JSON.parse(readFileSync(this.file(pair), "utf8")) as {
        loaded?: Record<string, string[]>;
        shown?: string[];
        drawn?: Record<string, string[]>;
        passing?: Record<string, string[]>;
        viewed?: Record<string, string>;
        requested?: Record<string, { base?: string[]; branch?: string[] }>;
        partly?: Record<string, Partial<Record<Side, Record<string, HeardInPart>>>>;
      };
      for (const [p, fs] of Object.entries(saved.loaded ?? {})) s.loaded.set(p, new Set(fs));
      for (const p of saved.shown ?? []) s.shown.add(p);
      for (const [p, fs] of Object.entries(saved.drawn ?? {})) s.drawn.set(p, new Set(fs));
      for (const [p, fs] of Object.entries(saved.passing ?? {})) s.passing.set(p, new Set(fs));
      for (const [p, d] of Object.entries(saved.viewed ?? {})) s.viewed.set(p, d);
      // The endpoints a page requested outlive a restart of the keeper, as the pages seen do.
      for (const [k, by] of Object.entries(saved.requested ?? {}))
        s.requested.set(k, { base: new Set(by.base ?? []), branch: new Set(by.branch ?? []) });
      for (const [k, by] of Object.entries(saved.partly ?? {}))
        s.partly.set(k, {
          base: new Map(Object.entries(by.base ?? {})),
          branch: new Map(Object.entries(by.branch ?? {})),
        });
    } catch {
      // nothing saved yet
    }
    this.pairs.set(pair.hash, s);
    const review = await this.deps.reviewOf(pair);
    const state = s;
    // A change the map's own write made is no news for the map.
    s.unsubscribe = review.onChange(() => {
      if (!state.writing) this.schedule(state);
    });
    return s;
  }

  /**
   * The map now. `read` — for a request without the token: the last map while what it was
   * computed from holds, else computed anew and written nowhere (no files into the review, no stamp, no seen-at memory).
   * Without it — the keeper's own work (`MapWrites.now`: the pair is up, any word of it): computed and written.
   * A write is answered from the last map only if that one was written itself (a read's map gave
   * the review nothing) and its round is stamped compared — the same inputs, the same map, nothing to write again (the
   * cost of a word of the pair: a tick of its liveness, a database filled). What else the map stands on (the pages'
   * reports, the review) recomputes it as it changes (`schedule`).
   */
  async get(pair: Pair, read = false): Promise<BranchMap> {
    const s = await this.stateOf(pair);
    const inputs = await this.inputsOf(s.pair);
    const last = s.map;
    const fresh = last?.key === inputs.key && (last.until === undefined || Date.now() < last.until);
    if (fresh && (read || (last.written && (await this.comparedOn(s.pair))))) return last.map;
    return this.compute(s, inputs, read);
  }

  /** The going round of the pair's review is of its commits and stamped compared (review/checked.ts). */
  private async comparedOn(pair: Pair): Promise<boolean> {
    const round = (await this.deps.reviewOf(pair)).get().rounds.at(-1);
    const { base, branch } = pair.sides;
    return (
      round?.base === base.sha && round.branch === branch.sha && round.comparedAt !== undefined
    );
  }

  /**
   * What the map stands on besides the review and the pages' reports (those recompute it as they
   * change): the commits, the services' folders and which of them are web apps now.
   */
  private async inputsOf(pair: Pair): Promise<Inputs> {
    const services = Object.fromEntries(
      Object.entries(this.deps.config().services).map(([n, svc]) => [n, svc.cwd]),
    );
    const web = await this.deps.webServices(pair);
    const webDirs = web.map((n) => services[n] ?? ".");
    const { base, branch } = pair.sides;
    const key = [base.sha, branch.sha, web.join(","), JSON.stringify(services)].join("␟");
    return { services, web, webDirs, key };
  }

  /**
   * A document of a version loaded these paths while showing `page`. `app` — the web app
   * whose frame it was; its paths are read by that app's module map only (two apps serve
   * `/src/lib/api.ts` each from its own folder). Without it, or an app that is not one — every one.
   * The page is kept as that app's (`pageKey`) — «/» of play is not «/» of web.
   * No paths: the page was reached inside the app with nothing new to load — shown, not reported.
   * Only the paths the version's proxy served count; a report none of whose paths it served says
   * nothing at all, not even that the page was shown.
   */
  async loaded(pair: Pair, side: Side, page: string, said: string[], app?: string): Promise<void> {
    const heard = await this.heardReport(pair, side, page, said, app);
    if (!heard) return;
    // The versions diverged — the page is on screen (the requests after it are its, not the last
    // page's), but it is no page seen: nothing it loaded is taken, and it is open in neither version for the map.
    if (partedNow(heard.s)) {
      this.onScreen(heard.s, side, heard.key);
      return;
    }
    const { urls, s, web, own, key } = heard;
    // A page first visited on this commit shows anew the files a new round changed: the map is asked again even
    // when the report tells nothing else. So does a page the other version now reported too (open in both).
    const both = this.reportedBy(s, key, side);
    // A page left is heard out here — a form's POST that leads back to a page already open changes no file of
    // the map, and nothing else would ask it again (a refactor of a notes repository: «7 of 9 done» after every POST was sent).
    // Heard as the recompute hears them: a request the observer cannot tell of fails no report of a page.
    let left = false;
    if (this.onScreen(s, side, key)) {
      try {
        left = this.hearRequests(s);
      } catch {}
    }
    const anew = this.visitedAnew(s, key) || both || left;
    if (!urls.length) {
      if (s.shown.has(key) || s.loaded.has(key)) {
        if (anew) this.schedule(s);
        return;
      }
      s.shown.add(key);
      this.save(s);
      this.schedule(s);
      return;
    }
    const files = new Set(s.loaded.get(key) ?? []);
    const before = files.size;
    for (const f of await this.filesOf(s, side, own ? [own] : web, urls)) files.add(f);
    if (files.size === before && s.loaded.has(key)) {
      if (anew) this.schedule(s);
      return;
    }
    s.loaded.set(key, files);
    this.save(s);
    this.schedule(s);
  }

  /**
   * A document of a version drew React components whose code is at these
   * paths while showing `page` (of `app`, as `loaded`). Kept per page, both versions, all along: a component
   * drawn once there is drawn on that page. Only the paths the version's proxy served count; a report none
   * of whose paths it served says nothing. `passing` — drawn in a passing
   * snapshot only (a hover); such a file is passing on the page until a kept snapshot of either version draws it.
   */
  async drawn(
    pair: Pair,
    side: Side,
    page: string,
    said: string[],
    app?: string,
    passing = false,
  ): Promise<void> {
    const heard = await this.heardReport(pair, side, page, said, app);
    if (!heard || partedNow(heard.s)) return;
    const { urls, s, web, own, key } = heard;
    const files = new Set(s.drawn.get(key) ?? []);
    const passingFiles = new Set(s.passing.get(key) ?? []);
    let changed = !s.drawn.has(key);
    for (const f of await this.filesOf(s, side, own ? [own] : web, urls)) {
      if (!files.has(f)) {
        files.add(f);
        if (passing) passingFiles.add(f);
        changed = true;
      } else if (!passing && passingFiles.delete(f)) changed = true;
    }
    if (!changed) return;
    s.drawn.set(key, files);
    if (passingFiles.size) s.passing.set(key, passingFiles);
    else s.passing.delete(key);
    this.save(s);
    this.schedule(s);
  }

  /**
   * The screen says the versions diverged (`on`) or no longer are.
   * While they are, no page becomes seen: its reports and the requests made then are not taken. After, a page opened again
   * counts.
   */
  async parted(pair: Pair, on: boolean): Promise<void> {
    const s = await this.stateOf(pair);
    const open = s.parted.at(-1);
    const now = Date.now();
    if (on && (!open || open.to !== undefined)) s.parted.push({ from: now });
    else if (!on && open && open.to === undefined) open.to = now;
    if (s.parted.length > PARTED_KEPT) s.parted.splice(0, s.parted.length - PARTED_KEPT);
  }

  /**
   * The common start of `loaded` and `drawn`: the paths the version's proxy served (a report none of whose paths it
   * served says nothing: null), the pair's state, the web services, the app the page is kept as (`own`) and its key.
   */
  private async heardReport(pair: Pair, side: Side, page: string, said: string[], app?: string) {
    const urls = said.length ? this.deps.served(pair, side, app, said) : said;
    if (said.length && !urls.length) return null;
    const s = await this.stateOf(pair);
    const web = await this.deps.webServices(pair);
    const own = app && web.includes(app) ? app : null;
    return { urls, s, web, own, key: pageKey(page, own) };
  }

  /** The repo files a version's documents name by `urls`, read by the module maps of `services`. */
  private async filesOf(s: PairState, side: Side, services: string[], urls: string[]) {
    const config = this.deps.config();
    const out = new Set<string>();
    for (const service of services) {
      const mapper = this.mapperOf(s, side, service, config);
      for (const url of urls) for (const f of await mapper.files(url)) out.add(f);
    }
    return out;
  }

  /**
   * Note that `side` reported the page `key` — a page new to the map is open in that version only
   * until the other reports it too (`oneSided`). True when that made it open in both. Pages kept on disk count as open in
   * both: only a page heard in this keeper's life can be one-sided.
   */
  private reportedBy(s: PairState, key: string, side: Side): boolean {
    const one = s.oneSided.get(key);
    if (one === undefined) {
      if (!s.loaded.has(key) && !s.shown.has(key)) s.oneSided.set(key, side);
      return false;
    }
    if (one === side) return false;
    s.oneSided.delete(key);
    return true;
  }

  /**
   * `side` put the page `key` on screen now (a report of another page than its last). True — it is
   * another page: the last one's time on screen is over.
   */
  private onScreen(s: PairState, side: Side, key: string): boolean {
    const list = s.reports[side];
    if (list.at(-1)?.key === key) return false;
    list.push({ key, at: Date.now() });
    return true;
  }

  /**
   * The requests the observer saw, tied to the pages by time. A page's time on screen in a
   * version starts at the document it began with (a document asked after the version's report before it) or else at that
   * report, and ends at the version's next report or document. What was heard is kept; the reports already read but the
   * last are let go past REPORTS_KEPT. True — a page heard a request it had not.
   */
  private hearRequests(s: PairState): boolean {
    let grew = false;
    const seen = this.deps.requestsSeen;
    if (!seen) return false;
    const doc = (side: Side, t: number) => this.deps.documentAfter?.(s.pair, side, t);
    for (const side of ["base", "branch"] as const) {
      const list = s.reports[side];
      /** Where page `i`'s time begins: its document, else its report less the time a first snapshot takes. */
      const startOf = (i: number): number => {
        const r = list[i] as { at: number };
        const before = list[i - 1]?.at ?? Number.NEGATIVE_INFINITY;
        const began = doc(side, before);
        return began !== undefined && began <= r.at
          ? began
          : Math.max(before, r.at - FIRST_SNAPSHOT_MS);
      };
      // The windows read before are read again only near the end: a request is heard when its answer ends.
      const from0 = Math.max(0, s.heardUpTo[side] - 2);
      list.forEach((r, i) => {
        if (i < from0) return;
        const next = Math.min(
          i + 1 < list.length ? startOf(i + 1) : Number.POSITIVE_INFINITY,
          doc(side, r.at) ?? Number.POSITIVE_INFINITY,
        );
        // What was asked while the versions were diverged is not heard.
        const asked = outside(s.parted, startOf(i), next).flatMap(([a, b]) =>
          seen(s.pair, side, a, b),
        );
        if (!asked.length) return;
        let heard = s.requested.get(r.key);
        if (!heard) {
          heard = { base: new Set(), branch: new Set() };
          s.requested.set(r.key, heard);
        }
        for (const q of asked) {
          const request = `${q.method} ${q.path}`;
          const anew = !heard[side].has(request);
          heard[side].add(request);
          if (this.hearAnswer(s, r.key, side, request, anew, q.answer) || anew) grew = true;
        }
      });
      if (list.length > REPORTS_KEPT) list.splice(0, list.length - REPORTS_KEPT);
      s.heardUpTo[side] = list.length;
    }
    // Kept on disk too: a restart of the keeper must not unsee an API file.
    if (grew) this.save(s);
    return grew;
  }

  /**
   * How much of an answer to `request` was read on the page `key`; true — that changed what is known. A part holds on its
   * commit whatever else is read there: what was left of it nobody compared. No answer at all (given up, cut off on its
   * way) counts only until one comes, and says nothing against one that came.
   */
  private hearAnswer(
    s: PairState,
    key: string,
    side: Side,
    request: string,
    anew: boolean,
    answer: AnswerRead = { read: "full" },
  ): boolean {
    const sha = s.pair.sides.branch.sha;
    const had = s.partly.get(key)?.[side].get(request);
    const holds = had && !had.none && had.sha === sha;
    if (holds || (answer.read === "none" && !anew)) return false;
    if (answer.read === "full") return s.partly.get(key)?.[side].delete(request) ?? false;
    let page = s.partly.get(key);
    if (!page) {
      page = { base: new Map(), branch: new Map() };
      s.partly.set(key, page);
    }
    const rows = answer.read === "part" ? answer.rows : undefined;
    page[side].set(request, {
      sha,
      ...(rows ? { rows } : {}),
      ...(answer.read === "none" ? { none: true as const } : {}),
    });
    return true;
  }

  /** The endpoints a backend file of the branch defines (routes.ts), read once per commit. */
  /**
   * After the recheck: the endpoints of the backend services whose handlers use `path` (routes.ts `endpointsUsing`), read
   * once per commit, over the services' own import graph (built when first asked).
   */
  private endpointsUsingAt(
    s: PairState,
    services: Record<string, string>,
    web: string[],
    path: string,
  ): Endpoint[] {
    const { sha, dir } = s.pair.sides.branch;
    const key = `using␟${sha}␟${path}`;
    let out = s.endpoints.get(key);
    if (out) return out;
    const dirs = Object.entries(services)
      .filter(([n]) => !web.includes(n))
      .map(([, d]) => d)
      .sort();
    const gkey = `${sha}␟${dirs.join("␟")}`;
    let graph = s.backendGraphs.get(gkey);
    if (!graph && dirs.length && existsSync(dir)) {
      graph = buildGraph(dir, dirs);
      if (settled(s.pair)) s.backendGraphs.set(gkey, graph);
    }
    out = graph ? endpointsUsing(realpathSync(dir), graph, path) : [];
    if (settled(s.pair)) s.endpoints.set(key, out);
    return out;
  }

  /** `exportsTouched` of a changed file, parsed once per pair of commits (the map is computed on every page report). */
  private exportsTouchedAt(
    s: PairState,
    path: string,
    diff: readonly DiffFile[],
    readFile: (path: string) => string | null,
  ): string[] | null {
    const { base, branch } = s.pair.sides;
    const key = `${base.sha}␟${branch.sha}␟${path}`;
    const known = s.touched.get(key);
    if (known !== undefined) return known;
    const f = diff.find((d) => d.path === path);
    const text = readFile(path);
    const out = f && text !== null ? exportsTouched(path, text, f) : null;
    if (settled(s.pair)) s.touched.set(key, out);
    return out;
  }

  private endpointsAt(s: PairState, path: string): Endpoint[] {
    const { sha, dir } = s.pair.sides.branch;
    const key = `${sha}␟${path}`;
    let out = s.endpoints.get(key);
    if (!out) {
      try {
        out = endpointsOf(path, readFileSync(join(dir, path), "utf8"));
      } catch {
        out = [];
      }
      s.endpoints.set(key, out);
    }
    return out;
  }

  /**
   * The first file of the branch's web code (the import graph of its web apps) that calls one of
   * `endpoints` and reads `field` off what it got (`.field`, `?.field`, `["field"]`, `{ field }`), with the line; null — none. Read
   * once per commit: only an answer that lost a field asks.
   */
  private readerOf(
    s: PairState,
    graph: ImportGraph,
    field: string,
    endpoints: readonly string[],
    readFile: (p: string) => string | null,
  ): { file: string; line: number } | null {
    const key = `${s.pair.sides.branch.sha}␟${field}␟${endpoints.join("␟")}`;
    const known = s.readers.get(key);
    if (known !== undefined) return known;
    const calls = endpoints.map((e) => clientCallPattern(e.replace(/^[A-Z]+\s+/, "")));
    const reads = readsField(field);
    let found: { file: string; line: number } | null = null;
    for (const path of [...graph.nodes.keys()].sort()) {
      const text = readFile(path);
      if (!text?.includes(field) || !calls.some((c) => c.test(text))) continue;
      const at = text.split("\n").findIndex((l) => reads.test(l));
      if (at >= 0) {
        found = { file: path, line: at + 1 };
        break;
      }
    }
    s.readers.set(key, found);
    return found;
  }

  /** Note `key` visited on the pair's branch commit; true the first time on this commit. */
  private visitedAnew(s: PairState, key: string): boolean {
    const sha = s.pair.sides.branch.sha;
    if (s.fresh?.sha !== sha) s.fresh = { sha, pages: new Set() };
    if (s.fresh.pages.has(key)) return false;
    s.fresh.pages.add(key);
    return true;
  }

  /**
   * The module map of a service of a version, kept by everything it reads: the commit, the port its
   * dev server answers on (a pair up again may be on another) and the service's folder.
   */
  private mapperOf(s: PairState, side: Side, service: string, config: Config): ModuleMapper {
    const { sha, ports, dir } = s.pair.sides[side];
    const port = ports[service];
    const webDir = config.services[service]?.cwd ?? ".";
    const key = [side, service, sha, port ?? "", webDir].join("␟");
    let m = s.mappers.get(key);
    if (!m) {
      m = new ModuleMapper({
        worktree: dir,
        webDir,
        // A refused connection throws: the mapper does not keep what it could not ask.
        fetchText: port
          ? async (path) => {
              const r = await fetch(`http://localhost:${port}${path}`);
              return r.ok ? await r.text() : null;
            }
          : undefined,
      });
      if (settled(s.pair)) s.mappers.set(key, m);
    }
    return m;
  }

  private save(s: PairState) {
    const file = this.file(s.pair);
    const loaded = sortedSets(s.loaded);
    // Without pages shown in the app the file is as before them (state-files.test.ts).
    const shown = s.shown.size ? { shown: [...s.shown].sort() } : {};
    // Nor without what the pages drew.
    const drawn = s.drawn.size ? { drawn: sortedSets(byPage(s.drawn)) } : {};
    // Nor without what they drew only in passing.
    const passing = s.passing.size ? { passing: sortedSets(byPage(s.passing)) } : {};
    // Nor without a file seen through its items.
    const paths = [...s.viewed.keys()].sort();
    const viewed = paths.length
      ? { viewed: Object.fromEntries(paths.map((p) => [p, s.viewed.get(p)])) }
      : {};
    // Nor without endpoints a page requested.
    const keys = [...s.requested.keys()].sort();
    const requested = keys.length
      ? {
          requested: Object.fromEntries(
            keys.map((k) => {
              const by = s.requested.get(k) as Record<Side, Set<string>>;
              return [k, { base: [...by.base].sort(), branch: [...by.branch].sort() }];
            }),
          ),
        }
      : {};
    // Nor without an answer not read in full.
    const inPart = [...s.partly].filter(([, by]) => by.base.size || by.branch.size).sort();
    const partly = inPart.length
      ? {
          partly: Object.fromEntries(
            inPart.map(([k, by]) => [
              k,
              {
                base: Object.fromEntries([...by.base].sort()),
                branch: Object.fromEntries([...by.branch].sort()),
              },
            ]),
          ),
        }
      : {};
    writeAtomic(
      file,
      `${JSON.stringify({ loaded, ...shown, ...drawn, ...passing, ...viewed, ...requested, ...partly }, null, 2)}\n`,
    );
  }

  private schedule(s: PairState) {
    if (s.timer) clearTimeout(s.timer);
    s.timer = setTimeout(() => {
      s.timer = undefined;
      void this.compute(s).catch(() => {});
    }, 250);
  }

  /**
   * The version at its commit: graph and routes of its web folders, cached by sha and the folders.
   * The folders are part of the key: a map asked while the pair comes up knows no web app yet, and
   * the empty graph of that moment must not stand for the version.
   */
  private version(s: PairState, side: Side, webDirs: string[]): LinkVersion | undefined {
    const { dir, sha } = s.pair.sides[side];
    if (!existsSync(dir)) return undefined;
    const key = `${side}␟${sha}␟${webDirs.join("␟")}`;
    let v = s.versions.get(key);
    if (!v) {
      const graph = buildGraph(dir, webDirs);
      v = { graph, routes: findRoutes(dir, graph, webDirs) };
      if (settled(s.pair)) s.versions.set(key, v);
    }
    return v;
  }

  /** The changed files between the pair's commits, each hunk named by the function it is in. */
  private async diffOf(s: PairState): Promise<Diff> {
    const { base, branch } = s.pair.sides;
    const key = `${base.sha}..${branch.sha}`;
    if (s.diff?.key === key && (s.diff.until === undefined || Date.now() < s.diff.until))
      return s.diff;
    const { files, lockfiles, unshown } = await readDiff(
      this.deps.root,
      base.sha,
      branch.sha,
      serviceDirs(this.deps.config().services),
    );
    const ran = await versionsAt(this.deps.root, base.sha, branch.sha, files);
    this.scope(files, branch.dir);
    // A file whose version git could not read holds the merge as code — said in the
    // keeper's journal once per `base..sha`, read again UNREAD_RETRY_MS later, not at every word of the pair.
    const unread = [...ran].filter(([, v]) => v === UNREAD).map(([p]) => p);
    const diff: Diff = {
      key,
      files,
      lockfiles,
      unshown,
      ran,
      ...(unread.length ? { until: Date.now() + UNREAD_RETRY_MS } : {}),
    };
    if (unread.length && s.unreadSaid !== key) {
      s.unreadSaid = key;
      const some = unread.slice(0, 5).join(", ") + (unread.length > 5 ? ", …" : "");
      console.error(
        `twinfork: ${s.pair.branch}: ${unread.length} changed file(s) not read at ${key} (${some}): they hold the merge as code`,
      );
    }
    if (settled(s.pair)) s.diff = diff;
    return diff;
  }

  /** The function each hunk is in, for the place of a root in the code (and of a component). */
  private scope(files: DiffFile[], dir: string) {
    for (const f of files) {
      if (f.status === "deleted" || !f.hunks.length) continue;
      try {
        f.hunks = withScopes(f.hunks, readFileSync(join(dir, f.path), "utf8"), f.path);
      } catch {
        // the worktree is gone or the file is binary: hunks without names
      }
    }
  }

  /**
   * What this round's code touched of the items — the round before's commit → this round's, while the map is of
   * this round's commit. Only the files the branch changes against base: a round that took main in brings main's own
   * files, and they are no work of the agent's.
   */
  private async roundOf(
    s: PairState,
    review: ReviewFile,
    map: BranchMap,
    entries: readonly Entry[],
    diff: DiffFile[],
  ): Promise<RoundCode | undefined> {
    const now = review.rounds.at(-1);
    const before = review.rounds.at(-2);
    if (!now || !before || now.branch !== s.pair.sides.branch.sha) return undefined;
    const read = await this.roundDiffOf(s, before.branch, now.branch);
    if (!read) return undefined;
    const ours = new Set(diff.map((d) => d.path));
    const files = read.files.filter((f) => ours.has(f.path));
    return {
      n: now.n,
      since: before.branch,
      commits: read.commits,
      ...touchedBy(files, touchItemsOf(map, entries)),
    };
  }

  private async roundDiffOf(s: PairState, since: string, sha: string) {
    const key = `${since}..${sha}`;
    if (s.roundDiff?.key === key) return s.roundDiff.value;
    let value: { files: RoundFile[]; commits: number } | null = null;
    try {
      const [files, count] = await Promise.all([
        changedFiles(this.deps.root, since, sha, serviceDirs(this.deps.config().services)),
        git(this.deps.root, ["rev-list", "--count", key]),
      ]);
      this.scope(files, s.pair.sides.branch.dir);
      const commits = Number(count.trim());
      value = { files: files.map(roundFileOf), commits: Number.isFinite(commits) ? commits : 0 };
    } catch {
      // the commit of the round before is gone (a rewritten branch): no round code to tell
    }
    if (settled(s.pair)) s.roundDiff = { key, value };
    return value;
  }

  private async compute(s: PairState, given?: Inputs, read = false): Promise<BranchMap> {
    const { pair } = s;
    const { services, web, webDirs, key } = given ?? (await this.inputsOf(pair));
    const diffNow = await this.diffOf(s);
    const { files: diff, lockfiles, unshown, ran, until } = diffNow;
    const branch = this.version(s, "branch", webDirs);
    if (!branch) return { files: [] };
    const review = await this.deps.reviewOf(pair);
    const items = review.get().items;
    const entries = items.map((i) => i.subject).filter(isEntry);
    const digests = new Map(diff.map((d) => [d.path, digestOf(d)]));
    // The digest each file was last seen at: kept by the map, else the review's record of a file it put under
    // «seen» (a map file kept before it remembered).
    const seenAt = new Map(s.viewed);
    for (const i of items) {
      const f = i.subject;
      if (f.kind === "file" && f.group === "seen" && f.digest && !seenAt.has(f.path))
        seenAt.set(f.path, f.digest);
    }
    const changed = new Set(
      [...seenAt].filter(([p, d]) => digests.has(p) && digests.get(p) !== d).map(([p]) => p),
    );
    const fresh = s.fresh?.sha === pair.sides.branch.sha ? s.fresh.pages : [];
    this.hearRequests(s);
    const requested = new Map(
      [...s.requested].map(([k, by]) => [k, { base: [...by.base], branch: [...by.branch] }]),
    );
    const readFile = (p: string): string | null => {
      try {
        return readFileSync(join(pair.sides.branch.dir, p), "utf8");
      } catch {
        return null;
      }
    };
    const byItems = linkFiles({
      files: diff,
      branch,
      base: diff.some((f) => f.status === "deleted") ? this.version(s, "base", webDirs) : undefined,
      services,
      web,
      loaded: s.loaded,
      shown: s.shown,
      drawn: s.drawn,
      passing: s.passing,
      entries,
      changed,
      fresh,
      oneSided: s.oneSided.keys(),
      requested,
      partly: s.partly,
      endpointsOf: (p) => this.endpointsAt(s, p),
      endpointsUsing: (p) => this.endpointsUsingAt(s, services, web, p),
      exportsTouched: (p) => this.exportsTouchedAt(s, p, diff, readFile),
      readFile,
      ran,
      placeOf: (p) => placeIn(diffNow, p, readFile),
    });
    // Of a file its items showed, the changed lines none of them shows wait (unshown.ts).
    // Of a server file, the lines that took a field out of an answer the web code still reads wait too.
    const linked = withStillRead(
      withBeyond(
        withUnshown(byItems, entries, (f) => linesIn(diffNow, f, readFile)),
        (f) => linesIn(diffNow, f, readFile),
      ),
      entries,
      (field, endpoints) => this.readerOf(s, branch.graph, field, endpoints, readFile),
      (p) => this.endpointsAt(s, p).map((e) => e.endpoint),
    );
    if (!read) this.remember(s, linked, digests, seenAt);
    const round = await this.roundOf(s, review.get(), linked, entries, diff);
    const content: BranchMap = {
      ...linked,
      ...(round ? { round } : {}),
      ...(lockfiles.length ? { lockfiles } : {}),
      ...(unshown.length ? { unshown } : {}),
    };
    // Named once here, not compared by each open screen on each event.
    const map: BranchMap = { ...content, revision: hash(JSON.stringify(content)) };
    // What was computed while the pair is not up (no worktree yet, an old checkout) is not kept. A map with a file git
    // could not read holds as long as its diff (UNREAD_RETRY_MS). A read's map does not take the place of a written one
    // of the same inputs.
    const written = !read;
    if (settled(pair) && (written || !(s.map?.key === key && s.map.written)))
      s.map = { key, map, written, ...(until === undefined ? {} : { until }) };
    if (read) return map;
    s.writing = true;
    try {
      this.toReview(s, review, map, diff);
      // The map of the round's commits gave the review its files — the
      // comparison computed the round (review/checked.ts). One computed while the pair is not up is not that round's.
      if (settled(pair)) review.compared(pair.sides.base.sha, pair.sides.branch.sha);
    } finally {
      s.writing = false;
    }
    this.deps.broadcast("branchmap", { hash: pair.hash, map });
    return map;
  }

  /**
   * What each file was seen at, after this map: a seen file — at its digest now; one changed since it was seen
   * keeps the digest it was seen at, until a page shows it again. Files gone from the diff are let go.
   */
  private remember(
    s: PairState,
    map: BranchMap,
    digests: Map<string, string | undefined>,
    seenAt: Map<string, string>,
  ) {
    const next = new Map<string, string>();
    for (const f of map.files) {
      const now = digests.get(f.path);
      const was = seenAt.get(f.path);
      if (f.at.group === "seen" && now) next.set(f.path, now);
      else if (was) next.set(f.path, was);
    }
    const same = next.size === s.viewed.size && [...next].every(([p, d]) => s.viewed.get(p) === d);
    if (same) return;
    s.viewed = next;
    this.save(s);
  }

  /** Files as review items, and where to look for each entry; only when something changed. */
  private toReview(s: PairState, review: ReviewStore, map: BranchMap, diff: DiffFile[]) {
    const lines = new Map(diff.map((d) => [d.path, d]));
    const upsert: FileSubject[] = map.files.map((f) =>
      fileSubjectOf(f, digestOf(lines.get(f.path))),
    );
    const where = filesOfEntries(map);
    const current = review.get().items;
    const files: Record<string, string[]> = {};
    for (const i of current) {
      if (!isEntry(i.subject)) continue;
      const w = where.get(i.id) ?? [];
      if (w.join("\n") !== i.files.join("\n")) files[i.id] = w;
    }
    const inMap = new Set(upsert.map((u) => u.uid));
    // A file that left the diff: without a conversation it is let go; with one the conversation is
    // kept and the item is marked gone (it counts for nothing and holds no merge).
    const left = current.filter((i) => i.subject.kind === "file" && !inMap.has(i.id));
    const drop = left.filter((i) => !i.thread.length).map((i) => i.id);
    const gone = left.filter((i) => i.thread.length && i.gone === undefined).map((i) => i.id);
    const changedSubjects = upsert.filter((u) => {
      const had = current.find((i) => i.id === u.uid)?.subject;
      return !had || JSON.stringify(had) !== JSON.stringify(u);
    });
    const update = { upsert: changedSubjects, files, drop, gone };
    const sig = JSON.stringify(update);
    const changed =
      changedSubjects.length || Object.keys(files).length || drop.length || gone.length;
    if (!changed || sig === s.applied) return;
    s.applied = sig;
    review.see(update);
  }

  /** The pair moved to new commits or went away: forget what was computed for it. */
  forget(hash: string) {
    const s = this.pairs.get(hash);
    if (!s) return;
    if (s.timer) clearTimeout(s.timer);
    s.unsubscribe?.();
    this.pairs.delete(hash);
  }
}
