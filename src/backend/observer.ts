// Backend observation of one pair: request traces from the two proxies and the database
// counters of the two servers, turned into findings for one action at a time.
//
// The observer keeps the clock: it reads a version's counters whenever the version goes from idle
// to busy (its first in-flight request starts), shortly after it goes back to idle, and every
// second while it stays idle. What was read, and an action's database work out of it, is the
// version's CounterTimeline (src/backend/counter-timeline.ts).
//
// A stream (an event stream, a chunked answer still open) is no longer in flight once
// the proxy says it is one — it would hold the version busy for minutes.
//
// The proxies also say when a version asks for a page and when that page is answered (for
// a page with the agent, the moment is its document's epoch). A page load's window that ran out of
// time while a version was still waiting for its page did not see that version on the page: the
// observer waits for the page and takes the version's window up to where it settled there (a slow page is waited for, not thrown away); a page that never came is
// not compared.

import { cutRows, isCut, maskedNow } from "../data/normalize.js";
import type { NoisePlace, NoisyField, NoValue, RequestFact, WrittenIn } from "../data/types.js";
import { PagesInFlight } from "../document.js";
import type { AnswerRead } from "../http-shape/answer-read.js";
import {
  isDataAnswer,
  isGivenUp,
  isNoise,
  isNotJson,
  isSafeMethod,
  pairRequests,
  requestKey,
} from "../http-shape/pairing.js";
import { Serial } from "../serial.js";
import { DB_WORDS } from "../text/backend-words.js";
import {
  BASELINE_WAIT_MS,
  IDLE_SAMPLE_MS,
  NAV_QUIET_MS,
  NAV_WINDOW_MS,
  NEARBY_MS,
  OBSERVER_SETTLE_MS,
  PAGE_LOAD_MAX_MS,
  REPEAT_WAIT_MS,
  SAMPLE_WAIT_MS,
} from "../text/rules.js";
import { otherSide, SIDES, type Side } from "../types.js";
import { BaseRequestsSeen } from "./base-requests-seen.js";
import {
  branchStepFindings,
  compareAction,
  shapesSeen,
  TimingHistory,
  tooLarge,
  unmeasured,
} from "./compare.js";
import { CounterTimeline, inWindow, reaches, type Sample, type Span } from "./counter-timeline.js";
import { crowdedBy } from "./crowded.js";
import type { DataLedger } from "./data-ledger.js";
import { NoiseBook, noisePlaces } from "./noise.js";
import { Repeats } from "./repeats.js";
import { grown, growth, ofTables, opRows, type PartedTables, ReadBook } from "./tables.js";
import type {
  ActionFindings,
  ActionObservation,
  AskAgain,
  DataFacts,
  DataWriter,
  DbCounters,
  ObservedAction,
  RequestWindows,
  Trace,
  Windows,
  WroteFact,
} from "./types.js";

/** An action that gave nothing: no findings, nothing unmeasured. */
export const NOTHING_FOUND: ActionFindings = { findings: [], unmeasured: false };

const RING_SIZE = 2000;
/** Requests of the search kept to tell whose time ran beside them: a few seconds of it. */
const SEARCHED_KEPT = 1000;
/** How often a wait for a version's slow page looks again. */
const PAGE_POLL_MS = 50;
/** How long the end of a stretch of the ledger may wait for the requests under way: what they write is that stretch's. */
const LEDGER_WAIT_MS = 1000;
/** The last this many answers with a value keep it; older ones drop it to save memory. */
const VALUES_KEPT = 300;

/**
 * The requests a span read for the data check holds: past a cursor, whatever came since, however long ago the question was
 * asked. What is read is what its second asks are waited for — an answer told without its
 * noise is not told again past the cursor.
 */
const inSpan = (w: RequestWindows[Side]) =>
  w.after === undefined ? inWindow(w) : (t: Trace) => t.t0 >= w.t0;

interface SideState {
  traces: Trace[];
  /** Traces that came in all (the ring keeps the last RING_SIZE): the newest one's number, past `seq0`. */
  arrived: number;
  /** The traces that still hold their answer's value, oldest first. */
  valued: Trace[];
  /** What the version's counters said and when, and whether it is busy. */
  counters: CounterTimeline;
  timer: NodeJS.Timeout | undefined;
  /** The version's page requests, asked and answered — between the two it is between documents. */
  pages: PagesInFlight;
  /** When the version's latest request reached the proxy (a slow page's version settles after it). */
  lastAsk: number;
}

export interface PairObserverOptions {
  /** Reads a version's database counters; null when the version has no counters to read. */
  readCounters: Record<Side, (() => Promise<DbCounters>) | null>;
  /**
   * Reads base's table reads so far (src/db/counters.ts, `reads`) — around its second
   * asks, so what each request reads is learned (tables.ts, `ReadBook`); absent — not learned.
   */
  readTables?: (() => Promise<Record<string, number>>) | null;
  /**
   * The tables the pair's databases differ on by the person's steps — the pair's
   * backend keeps them past this observer (a restart keeps the databases); absent — none remembered.
   */
  parted?: PartedTables;
  /** Whose writes the databases hold: the pair's backend keeps it past this observer, as `parted`; absent — not counted. */
  ledger?: DataLedger;
  /** Idle time before the closing sample (default 50 ms). */
  settleMs?: number;
  /** How often an idle version's counters are read (default 1 s). */
  idleSampleMs?: number;
  /** Base idle this long before its requests are asked again (default REPEAT_QUIET_MS). */
  repeatQuietMs?: number;
  /** How long `ready` waits for the baseline reads (default BASELINE_WAIT_MS). */
  baselineWaitMs?: number;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Why a data request has no value: the proxy's word (too large, not read), else the
 * answer was not JSON, or its value was dropped to save memory; none — an answer without a body.
 */
function noValueOf(t: Trace): NoValue | undefined {
  if (t.value !== undefined) return undefined;
  if (t.noValue) return t.noValue;
  if (t.shape !== null) return "unread";
  return isNotJson(t) ? "not-json" : undefined;
}

/** How much of the answer of data request `t` was read (`AnswerRead`): what the branch map counts an API file seen by. */
function answerRead(t: Trace): AnswerRead {
  const noValue = noValueOf(t);
  // An answer a scenario's step set is not the server's.
  if (t.answered || isGivenUp(t) || noValue === "unread") return { read: "none" };
  if (noValue === "too-large") return { read: "part" };
  if (t.value === undefined) return { read: "full" };
  const value = maskedNow(t.value);
  if (!isCut(value)) return { read: "full" };
  const rows = cutRows(value);
  return { read: "part", ...(rows ? { rows } : {}) };
}

/** …told once per request: its value is let go later, and the branch map asks about the same spans again and again. */
const told = new WeakMap<Trace, AnswerRead>();
function answerReadOnce(t: Trace): AnswerRead {
  const had = told.get(t);
  if (had) return had;
  const read = answerRead(t);
  told.set(t, read);
  return read;
}

/** A request that may have written what its version wrote in an action. */
const writing = (t: Trace) => reaches(t) && !isSafeMethod(t.method);

/**
 * A table a mirrored action wrote
 * in `side` and not in the other parts the databases only if the other version wrote nothing at all in it («Cancel» in a
 * `confirm()` — no request), or a writing request of `side` found no pair in the other; otherwise both did the same
 * requests and the branch's code writes more — its writes item says so, and the verdict stays.
 */
function partsAlone(side: Side, seen: Record<Side, ActionObservation>): boolean {
  const theirs = seen[otherSide(side)].db?.writes ?? {};
  if (!Object.values(theirs).some((n) => n > 0)) return true;
  const groups = pairRequests(seen.base.traces.filter(writing), seen.branch.traces.filter(writing));
  return groups.some((g) => g[side].length > 0 && g[otherSide(side)].length === 0);
}

/** A data request as the data check has it; its value masked now (masking waits for the reading). */
function factOf(
  t: Trace,
  noise: NoisePlace[] | undefined,
  seq: number | undefined,
  after: WrittenIn | undefined,
): RequestFact {
  const noValue = noValueOf(t);
  return {
    t0: t.t0,
    method: t.method,
    path: t.path,
    query: t.query ?? "",
    body: t.body ?? null,
    status: t.status,
    ...(t.value !== undefined ? { value: maskedNow(t.value) } : {}),
    ...(noValue ? { noValue } : {}),
    ...(noise ? { noise } : {}),
    ...(after ? { after } : {}),
    ...(seq !== undefined ? { seq } : {}),
  };
}

export class PairObserver {
  private readonly sides: Record<Side, SideState>;
  private readonly history = new TimingHistory();
  /** Noise by experience: base's second asks, and what they taught. */
  private readonly repeats: Repeats;
  private readonly noise = new NoiseBook();
  /** What base's second asks taught of the tables each request reads. */
  private readonly reads = new ReadBook();
  /**
   * The observations under way that may part the databases or bring them even (a step done
   * in one version only, a mirrored action) — the answers asked for meanwhile wait for them (`requests`).
   */
  private readonly parting = new Set<Promise<unknown>>();
  /**
   * Base's requests in the session, and what base says to a GET only the branch made — a page
   * load's request base never made is an item; base is asked it beside its page, as its second asks are.
   */
  /** What runs on each version out of sight: no action's (`Repeats.spans`). */
  private readonly asides: Record<Side, Repeats>;
  /** When the records opened out of sight asked a version for something (`onSearch`). */
  private readonly searched: Span[] = [];
  private readonly baseSeen = new BaseRequestsSeen((trace, ask) => this.repeats.check(trace, ask));
  private readonly settleMs: number;
  private readonly idleSampleMs: number;
  private disposed = false;
  /** The baseline reads of both versions: written or failed. */
  private readonly baseline: Promise<unknown>;
  private baselined = false;
  /**
   * Where the numbers of the traces start (`RequestFact.seq`, a reader's cursor): past the numbers of
   * any observer before this one (a keeper started anew under a page still open), short of a
   * thousand traces a millisecond.
   */
  private readonly seq0 = Date.now() * 1000;

  constructor(private readonly opts: PairObserverOptions) {
    this.settleMs = opts.settleMs ?? OBSERVER_SETTLE_MS;
    this.idleSampleMs = opts.idleSampleMs ?? IDLE_SAMPLE_MS;
    const side = (): SideState => ({
      traces: [],
      arrived: 0,
      valued: [],
      counters: new CounterTimeline(this.idleSampleMs),
      timer: undefined,
      pages: new PagesInFlight(),
      lastAsk: 0,
    });
    this.sides = { base: side(), branch: side() };
    this.repeats = new Repeats(
      {
        idle: () => this.sides.base.counters.isIdle,
        started: () => this.started("base"),
        ended: () => this.ended("base"),
        learn: (trace, again) => this.noise.learn(trace, again),
        asked: (r) => opts.ledger?.served("base", r),
      },
      opts.repeatQuietMs,
    );
    this.asides = {
      base: this.repeats,
      // The branch is never asked again: only what its hidden page asks runs aside.
      branch: new Repeats({
        idle: () => this.sides.branch.counters.isIdle,
        started: () => this.started("branch"),
        ended: () => this.ended("branch"),
        learn: () => {},
        asked: (r) => opts.ledger?.served("branch", r),
      }),
    };
    // A baseline, so that the very first action has a «before» value.
    const reads: Promise<unknown>[] = [];
    for (const s of ["base", "branch"] as const) {
      reads.push(this.sample(s));
      this.whileIdle(s, this.idleSampleMs);
    }
    this.baseline = Promise.all(reads).then(() => {
      this.baselined = true;
      if (opts.ledger && !this.disposed) opts.ledger.stands(this.latest());
    });
  }

  /**
   * Resolves once the baseline reads of both versions are written or failed, or after `baselineWaitMs`: the
   * proxy opens after it, so the page's first request starts after a sample was read back (the rule on the
   * opening sample stays strict). A database that is slow or down holds it for the limit at most; never rejects.
   */
  ready(): Promise<void> {
    if (this.baselined) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, this.opts.baselineWaitMs ?? BASELINE_WAIT_MS);
      timer.unref();
      void this.baseline.then(() => {
        clearTimeout(timer);
        resolve();
      });
    });
  }

  /** Hook of the proxy: a request reached it; `page` — the browser asks for a page. */
  onRequestStart(side: Side, t0: number, page = false): void {
    const s = this.sides[side];
    this.opts.ledger?.opened();
    if (page) s.pages.asked(t0);
    s.lastAsk = Math.max(s.lastAsk, t0);
    if (side === "base") this.repeats.busy();
    this.started(side);
  }

  /** A request of the version is in flight: the first one after idle has the counters read. */
  private started(side: Side): void {
    const s = this.sides[side];
    if (s.counters.busy()) {
      clearTimeout(s.timer);
      void this.sample(side);
    }
  }

  /**
   * The keeper writes to the version's database itself, till the result is called: a scenario's rows, a command of it. No
   * request is in flight then, and unsaid those writes are the app's own work while idle — a table it is learned to write so
   * parts nothing from then on, and its rows are nobody's (tables.ts, `WriteNoise.idled`).
   */
  onWriting(side: Side): () => void {
    if (side === "base") this.repeats.busy();
    this.started(side);
    let over = false;
    return () => {
      if (!over) this.ended(side);
      over = true;
    };
  }

  /** Hook of the proxy: the page request that started at `t0` was answered at `at`. */
  onPage(side: Side, t0: number, at: number): void {
    this.sides[side].pages.answered(t0, at);
  }

  /**
   * Hook of the proxies: a request of a page Twinfork opened out of sight — base's second open, the branch's with its
   * data moved (the probe port). No request of the page on screen, so no trace of it: as a second ask, it is counted in
   * flight and what it does in the database is no action's.
   */
  onLook(side: Side, method: string, path: string): () => void {
    return this.asides[side].aside(method, path);
  }

  /**
   * Hook of the search ports: a request of a record opened out of sight — a hidden page's (`onLook`), and one of many: the
   * times of the person's requests beside it are not the code's (`crowdedOf`).
   */
  onSearch(side: Side, method: string, path: string): () => void {
    const ended = this.onLook(side, method, path);
    const span: Span = { t0: Date.now(), end: Number.POSITIVE_INFINITY };
    this.searched.push(span);
    if (this.searched.length > SEARCHED_KEPT) this.searched.shift();
    return () => {
      ended();
      span.end = Math.min(span.end, Date.now());
    };
  }

  /** Hook of the proxy: that request is a stream — no longer in flight for us. */
  onStream(side: Side, _t0: number): void {
    this.ended(side);
  }

  /**
   * Hook of the proxy: a response ended. `again` — asks that request once more: base's are asked
   * (noise by experience), the branch's never. `inBase` — asks base's
   * server the same: asked once if base never made such a request in the session (base-requests-seen.ts).
   */
  onTrace(trace: Trace, again?: AskAgain, inBase?: AskAgain): void {
    this.baseSeen.heard(trace, inBase);
    const s = this.sides[trace.side];
    if (reaches(trace)) this.opts.ledger?.served(trace.side, trace);
    s.traces.push(trace);
    s.arrived += 1;
    if (s.traces.length > RING_SIZE) s.traces.shift();
    if (trace.value !== undefined) {
      s.valued.push(trace);
      const old = s.valued.length > VALUES_KEPT ? s.valued.shift() : undefined;
      if (old) delete old.value;
    }
    // An answer a scenario's step set is no answer of the server: never asked again.
    if (again && trace.side === "base" && !trace.answered)
      this.repeats.add(trace, this.measured(trace, again));
    // A stream left the count when it turned out to be one.
    if (!trace.stream) this.ended(trace.side);
  }

  /**
   * Base's second ask of `trace`'s request, with the tables its statements read
   * counted around it — asked alone while base is idle (repeats.ts), they are that request's. And the rows base
   * wrote meanwhile, if no request of the page started: what a safe request writes (a session row, an audit line) it
   * writes whatever a step did — the pair takes it off a step's rows (tables.ts, `WriteNoise`).
   */
  private measured(trace: Trace, again: AskAgain): AskAgain {
    const reads = this.opts.readTables;
    const rows = this.opts.readCounters.base;
    if (!reads && !rows) return again;
    const counters = this.sides.base.counters;
    const both = () =>
      Promise.all([reads?.().catch(() => null) ?? null, rows?.().catch(() => null) ?? null]);
    return async () => {
      const started = counters.started;
      const at = Date.now();
      const [read0, rows0] = await both();
      const answer = await again();
      const [read1, rows1] = await both();
      if (!answer || this.disposed) return answer;
      if (read0 && read1) this.reads.learn(trace, grown(read0, read1));
      if (rows0 && rows1 && counters.started === started)
        this.opts.parted?.repeated(trace, growth(opRows(rows0), opRows(rows1)), at);
      return answer;
    };
  }

  private ended(side: Side): void {
    if (!this.sides[side].counters.idle()) return;
    this.whileIdle(side, this.settleMs);
    if (side === "base") this.repeats.quiet();
  }

  /** The closing sample after `first` ms of idle, then one every idleSampleMs while idle lasts. */
  private whileIdle(side: Side, first: number): void {
    const s = this.sides[side];
    if (!this.opts.readCounters[side]) return;
    clearTimeout(s.timer);
    s.timer = setTimeout(() => {
      if (!s.counters.isIdle) return;
      void this.sample(side);
      this.whileIdle(side, this.idleSampleMs);
    }, first);
    s.timer.unref();
  }

  /**
   * An observed action's findings. `oneSided` — see compareAction: true for a mirrored action, false
   * for a page load. `timedOut` — a page load's window that ran out of time: if a version was still
   * waiting for its page then, it had not reached the page — what it did by then is half of what it
   * does there; its window is taken on to where it settled on the page (`waitForPages`). A window
   * that ended otherwise (both settled, the next page began) is whole whatever a version asked for next.
   */
  async observe(action: ObservedAction): Promise<ActionFindings> {
    if (action.only)
      return this.whileParting(this.observeOnly(action.windows, action.only, action.noElement));
    const { oneSided, timedOut } = action;
    const windows = timedOut ? await this.waitForPages(action.windows) : action.windows;
    // A pair stopped while its slow page was waited for has nothing to say.
    if (!windows || this.disposed) return NOTHING_FOUND;
    const seen = Promise.all([
      this.observeSide("base", windows.base),
      this.observeSide("branch", windows.branch),
    ]).then(async ([base, branch]) => ({
      base,
      branch,
      // A mirrored action — the person's step done in both — that wrote in one only.
      parted: oneSided && (await this.wroteInOne({ base, branch }, windows)),
    }));
    const { base, branch, parted } = await (oneSided ? this.whileParting(seen) : seen);
    // The database work is measured first: base's second asks of the window, and the checks of a page load's requests
    // only the branch made, go after it.
    const alone = oneSided ? null : this.baseSeen.alone(base, branch);
    await this.repeats.settled(inWindow(windows.base), REPEAT_WAIT_MS);
    const requests = await alone;
    const large = tooLarge(base, branch);
    return {
      findings: compareAction(
        base,
        branch,
        this.history,
        oneSided,
        (ts) => this.noise.of(ts),
        requests ? { requests } : {},
      ),
      unmeasured: unmeasured(base, branch),
      ...(parted ? { parted: true as const } : {}),
      shapes: shapesSeen(base, branch),
      ...(large.length ? { tooLarge: large } : {}),
    };
  }

  /** An observation that may part the databases: the answers asked for meanwhile wait for it (`requests`). */
  private whileParting<T>(p: Promise<T>): Promise<T> {
    this.parting.add(p);
    const done = () => this.parting.delete(p);
    p.then(done, done);
    return p;
  }

  /**
   * A step done in one version only (`ObservedAction.only`, as the compare screen
   * sent it) — nothing to compare; the rows it wrote in that version are the pair's to remember (`parted`). Its window
   * is measured from its start each time — at a new document, then at its end — and counted once.
   * Done in the branch because base has no such element (`noElement`), what it wrote there is
   * the branch's alone — a writes item per table, its rows from the window's start each time it is measured.
   */
  private async observeOnly(
    windows: Windows,
    only: WrittenIn,
    noElement: ObservedAction["noElement"],
  ): Promise<ActionFindings> {
    const { side, step } = only;
    const parted = this.opts.parted;
    if ((side !== "base" && side !== "branch") || typeof step !== "string" || !parted)
      return NOTHING_FOUND;
    if (!this.opts.readCounters[side]) return NOTHING_FOUND;
    const w = windows[side];
    const rows = await this.sides[side].counters.written(w, (t) => this.sampleAfter(side, t));
    if (this.disposed) return NOTHING_FOUND;
    this.idled(parted);
    const served = this.served(side, w);
    const moved = parted.wrote(side, rows, () => only, w.t0, {
      served,
      window: `${side}:${w.t0}`,
    });
    const findings =
      side === "branch" && noElement
        ? branchStepFindings(
            this.sides.branch.traces.filter(inWindow(w)),
            parted.stepRows(rows, served, w.t0),
            noElement.subject,
          )
        : [];
    return { findings, unmeasured: false, ...(moved ? { parted: true as const } : {}) };
  }

  /**
   * The tables a mirrored
   * action wrote to in one version and not at all in the other («0 rows in base, n in the branch» — a `confirm()` said
   * «OK» in one, «Cancel» in the other) part the databases as a step done there only does — unless it is the
   * branch's code (`partsAlone`). Said by the write's own words (`DB_WORDS.write`, the writes item's). Says whether a
   * table parted or came even.
   */
  private async wroteInOne(
    seen: Record<Side, ActionObservation>,
    windows: Windows,
  ): Promise<boolean> {
    const parted = this.opts.parted;
    const { base, branch } = seen;
    if (!parted || !base.db || !branch.db || this.disposed) return false;
    const writes = { base: base.db.writes, branch: branch.db.writes };
    const at = Math.min(windows.base.t0, windows.branch.t0);
    this.idled(parted);
    let moved = false;
    for (const side of SIDES) {
      const theirs = writes[otherSide(side)];
      const alone = Object.entries(writes[side])
        .filter(([t, n]) => n > 0 && !((theirs[t] ?? 0) > 0))
        .map(([t]) => t);
      if (!alone.length || !partsAlone(side, seen)) continue;
      // The rows per kind of statement, as a step done in one version only counts them.
      const rows = await this.sides[side].counters.written(windows[side], (t) =>
        this.sampleAfter(side, t),
      );
      if (this.disposed) return moved;
      const by = (t: string) => ({ side, step: DB_WORDS.write(t) });
      const served = this.served(side, windows[side]);
      if (parted.wrote(side, ofTables(rows, new Set(alone)), by, at, { served })) moved = true;
    }
    return moved;
  }

  /**
   * The requests `side` served in `w` — the page's and those that ran aside (base's second asks, a hidden page's): what each
   * writes whatever a step did is not the step's (tables.ts, `WriteNoise`).
   */
  private served(side: Side, w: Windows[Side]): Array<{ method: string; path: string }> {
    const within = inWindow(w);
    const own = this.sides[side].traces.filter((t) => within(t) && reaches(t));
    return [...own, ...this.asides[side].spans().filter(within)];
  }

  /** What each version's database grew by while no request ran — the pair keeps it. */
  private idled(parted: PartedTables): void {
    for (const side of SIDES)
      for (const s of this.sides[side].counters.idleStretches()) parted.idled(side, s.tables, s.at);
  }

  /**
   * A timed-out page load's window, waited for. A version that was
   * waiting for its page at its window's end gets its window up to where it settled on that page
   * (`settledOn`), once the page came; the other version's window is as the session closed it.
   * Null — a version's page did not come PAGE_LOAD_MAX_MS after it was asked (the limit of a
   * page loading): that version never reached the page, and the window is not compared.
   */
  private async waitForPages(windows: Windows): Promise<Windows | null> {
    const [base, branch] = await Promise.all(SIDES.map((s) => this.pageEnd(s, windows[s].t1)));
    if (base == null || branch == null) return null;
    return {
      base: { t0: windows.base.t0, t1: base },
      branch: { t0: windows.branch.t0, t1: branch },
    };
  }

  /** Where the window of `side` that ended at `t1` ends, once its page came (see waitForPages). */
  private async pageEnd(side: Side, t1: number): Promise<number | null> {
    const pages = this.sides[side].pages;
    const asked = pages.waitedAt(t1)?.t0;
    if (asked === undefined) return t1;
    for (;;) {
      const page = pages.waitedAt(t1);
      if (this.disposed || page?.t0 !== asked) return null;
      if (page.at !== null) return this.settledOn(side, t1, asked, page.at);
      if (Date.now() > asked + PAGE_LOAD_MAX_MS) return null;
      await sleep(PAGE_POLL_MS);
    }
  }

  /**
   * Where a version settled on the page it asked for at `t0` and got at `at`, as the compare session
   * settles a page load: no request of it in flight and none started for NAV_QUIET_MS. No later than
   * a load's whole window after the page came (NAV_WINDOW_MS), nor than its next page asked — that
   * is a document of its own; never before `t1`, where the session closed the window.
   */
  private async settledOn(side: Side, t1: number, t0: number, at: number): Promise<number> {
    const s = this.sides[side];
    const limit = at + NAV_WINDOW_MS;
    for (;;) {
      const next = s.pages.askedAfter(t0);
      const now = Date.now();
      if (next !== undefined) return Math.max(t1, Math.min(next - 1, limit));
      if (this.disposed || now >= limit) return limit;
      if (s.counters.isIdle && now - Math.max(at, s.lastAsk) >= NAV_QUIET_MS) return now;
      await sleep(PAGE_POLL_MS);
    }
  }

  /**
   * What each version wrote over `span` (the «Decide» journal's «the step wrote nothing»): its writing requests that
   * reached the app, and the rows its database grew by between the samples around the span. A part not known is null —
   * the traces kept begin after the span's start, the version has no counters or no sample before it.
   */
  async wrote(span: { t0: number; t1: number }): Promise<WroteFact> {
    const within = inWindow(span);
    const of = async (side: Side) => {
      const s = this.sides[side];
      const covered = s.arrived <= s.traces.length || (s.traces[0]?.t0 ?? Infinity) <= span.t0;
      const requests = covered
        ? s.traces.filter((t) => writing(t) && within(t)).map((t) => `${t.method} ${t.path}`)
        : null;
      const rows = this.opts.readCounters[side]
        ? await s.counters.grew(span, (t) => this.sampleAfter(side, t))
        : null;
      return { requests, rows };
    };
    const [base, branch] = await Promise.all([of("base"), of("branch")]);
    return {
      requests: { base: base.requests, branch: branch.requests },
      rows: { base: base.rows, branch: branch.rows },
    };
  }

  /**
   * The data requests each version made in its window — what was asked and answered,
   * kept per version (comparing them is src/data's business). Static assets and pages left out;
   * a JSON answer the proxy did not read is a data request all the same, with why. The
   * places of the value base answered differently itself (noise by experience) and the fields of
   * `marked` (a person's «always differs», `.twinfork/noise.json`) go next to both versions'
   * answers of that request (`RequestFact.noise`) — the comparison goes without them: once
   * the window's second asks are done, or REPEAT_WAIT_MS passed. `marked` is asked then, not before the wait,
   * so a read that overlapped a person's mark cannot come back with the marks from before it. A span read past a cursor
   * (`RequestWindows.after`) gives only the answers that came after it, each with its number; a
   * value is masked here, when its request is read.
   */
  async requests(
    windows: RequestWindows,
    marked: () => readonly NoisyField[] = () => [],
  ): Promise<Record<Side, RequestFact[]>> {
    await Promise.all([
      this.repeats.settled(inSpan(windows.base), REPEAT_WAIT_MS),
      this.partingSettled(REPEAT_WAIT_MS),
    ]);
    const marks = marked();
    const read = {
      base: this.read("base", windows.base),
      branch: this.read("branch", windows.branch),
    };
    // Noise is of a request in both versions: paired over the whole spans, given past the cursors. So are the tables
    // the request reads that the databases differ on — told next to an answer that
    // began after the write that parted them (one from before shows what both databases had).
    const noise = new Map<Trace, NoisePlace[]>();
    const wrote = new Map<Trace, WrittenIn>();
    const traces = (side: Side) => read[side].map((r) => r.trace);
    for (const g of pairRequests(traces("base"), traces("branch"))) {
      const request = requestKey(g);
      const places = noisePlaces(
        this.noise.of(g.base)?.value,
        marks.filter((m) => m.request === request),
      );
      if (places.length) for (const t of [...g.base, ...g.branch]) noise.set(t, places);
      const tables = this.reads.of(g.base);
      for (const t of [...g.base, ...g.branch]) {
        const step = this.opts.parted?.readBy(tables, t.t0);
        if (step) wrote.set(t, step);
      }
    }
    const facts = (side: Side) => {
      const after = windows[side].after;
      return read[side]
        .filter((r) => after === undefined || r.seq > after)
        .map((r) =>
          factOf(
            r.trace,
            noise.get(r.trace),
            after === undefined ? undefined : r.seq,
            wrote.get(r.trace),
          ),
        );
    };
    return { base: facts("base"), branch: facts("branch") };
  }

  /** The observations that may part the databases, under way now, are done — or `ms` passed. */
  private async partingSettled(ms: number): Promise<void> {
    if (!this.parting.size) return;
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([
      Promise.allSettled([...this.parting]),
      new Promise<void>((r) => {
        timer = setTimeout(r, ms);
      }),
    ]);
    clearTimeout(timer);
  }

  /**
   * The data requests `side` made that started in [from, to) — what the branch map ties
   * to a page by its time on screen. Read only; the ring keeps the last RING_SIZE of them.
   */
  requestsBetween(
    side: Side,
    from: number,
    to: number,
  ): Array<{ method: string; path: string; answer: AnswerRead }> {
    return this.sides[side].traces
      .filter((t) => t.t0 >= from && t.t0 < to && !isNoise(t) && isDataAnswer(t))
      .map((t) => ({ method: t.method, path: t.path, answer: answerReadOnce(t) }));
  }

  /** When `side` next asked for a document after `t` — a page of its own begins; undefined — not yet. */
  documentAfter(side: Side, t: number): number | undefined {
    return this.sides[side].pages.askedAfter(t);
  }

  /** Every value place base's second asks found noisy so far: the found rows of «Noisy fields». */
  noisyFields(): NoisyField[] {
    return this.noise.found();
  }

  /**
   * A version's data requests in its span, each with its number (see `seq`): from `t0` to `t1`, or
   * from `t0` on when read past a cursor.
   */
  private read(side: Side, w: RequestWindows[Side]): Array<{ trace: Trace; seq: number }> {
    const s = this.sides[side];
    const within = inSpan(w);
    const first = this.seq0 + s.arrived - s.traces.length + 1;
    const out: Array<{ trace: Trace; seq: number }> = [];
    s.traces.forEach((t, i) => {
      if (within(t) && !isNoise(t) && isDataAnswer(t)) out.push({ trace: t, seq: first + i });
    });
    return out;
  }

  /** Stops the pending closing samples and second asks; the observer is not used afterwards. */
  dispose(): void {
    if (!this.disposed && this.baselined) this.opts.ledger?.leaves(this.latest());
    this.disposed = true;
    for (const s of Object.values(this.sides)) clearTimeout(s.timer);
    this.repeats.dispose();
  }

  /** Reads the version's counters into its timeline; null — it has none, or they could not be read. */
  private async sample(side: Side): Promise<DbCounters | null> {
    const read = this.opts.readCounters[side];
    if (!read) return null;
    const record = this.sides[side].counters.sample(Date.now());
    try {
      const counters = await read();
      record(counters, Date.now());
      return counters;
    } catch {
      // A database that is down or restarting yields no sample; the action gets no db delta.
      return null;
    }
  }

  private async observeSide(side: Side, w: Windows[Side]): Promise<ActionObservation> {
    const all = this.sides[side].traces;
    const traces = all.filter(inWindow(w));
    const nearby = all.filter((t) => t.t0 >= w.t0 - NEARBY_MS && t.t0 <= w.t1 + NEARBY_MS);
    const crowded = this.crowdedOf(traces);
    // A version without counters: nothing measured, nothing to say.
    if (!this.opts.readCounters[side]) return { traces, nearby, db: null, ...crowded };
    const asked = this.asides[side].spans();
    const db = await this.sides[side].counters.delta(
      w,
      all,
      (t) => this.sampleAfter(side, t),
      asked,
    );
    return "unmeasured" in db
      ? { traces, nearby, db: null, unmeasured: true, ...crowded }
      : { traces, nearby, db, ...crowded };
  }

  /** The requests whose time may be that of the pages opened out of sight. */
  private crowdedOf(traces: readonly Trace[]): Pick<ActionObservation, "crowded"> {
    const crowded = crowdedBy(traces, this.searched);
    return crowded.size ? { crowded } : {};
  }

  /** Each version's counters as last read. */
  private latest(): Record<Side, DbCounters | null> {
    const of = (side: Side) => this.sides[side].counters.last?.counters ?? null;
    return { base: of("base"), branch: of("branch") };
  }

  /** The stretches of the ledger, closed one at a time. */
  private readonly closing = new Serial();

  /**
   * The stretch of time since the last such word was `whose` (data-ledger.ts). `settle` — nothing begins until this is answered,
   * so the requests still under way end first, as far as LEDGER_WAIT_MS lets them: what they write is counted where they began.
   * Without it the counters are read at once: another's writes may follow. Says what wrote to the databases so far; null — they
   * have no counters.
   */
  dataWas(whose: DataWriter, settle: boolean): Promise<DataFacts | null> {
    const { ledger, parted, readCounters } = this.opts;
    if (!ledger || !parted || !readCounters.base || !readCounters.branch)
      return Promise.resolve(null);
    const close = async (): Promise<DataFacts> => {
      await this.baseline;
      const until = settle ? Date.now() + LEDGER_WAIT_MS : 0;
      while (SIDES.some((s) => !this.sides[s].counters.isIdle) && Date.now() < until)
        await sleep(10);
      const [base, branch] = await Promise.all([this.sample("base"), this.sample("branch")]);
      // The pair went down meanwhile: its last word is said (`dispose`).
      if (!this.disposed) {
        ledger.close(whose, { base, branch });
        this.idled(parted);
      }
      return ledger.facts(parted);
    };
    return this.closing.run("", close);
  }

  /** The first sample taken at or after `t`; waits for the settle sample, else reads now. */
  private async sampleAfter(side: Side, t: number): Promise<Sample | undefined> {
    const find = () => this.sides[side].counters.after(t);
    const deadline = Math.max(Date.now(), t) + this.settleMs + SAMPLE_WAIT_MS;
    for (;;) {
      const hit = find();
      if (hit) return hit;
      if (Date.now() >= deadline) break;
      await sleep(10);
    }
    await this.sample(side);
    return find();
  }
}
