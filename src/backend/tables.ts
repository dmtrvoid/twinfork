// A write that stays in one version's database parts the two databases — not for the documents it
// was done in (the comparison's border), but for as long as the databases keep it: until they
// get their data anew (made and seeded, seeded again, reset to a point — `dbLife`). An answer of
// a request that reads a table the databases differ on is told so next to it (`RequestFact.after`): the data check gives it no
// verdict.
// - What is remembered is the tables the databases differ on, not the steps: the rows each version wrote there per kind
//   of statement (an expense added in one version and one paid in the other are as many rows, not the same write),
//   from steps done in one version only (their windows, counter-timeline.ts `written`) and from steps repeated in both
//   that wrote in one only (the keeper's own `writes` finding of the action). The same step done by hand in both
//   versions brings a table even again, and its border goes by itself. The same kind of statement on other rows cannot
//   be told from it by the counters.
// - Which tables a request reads: learned from base's second asks (src/backend/repeats.ts) — asked alone while base is
//   idle, so the statements counted around the ask are that request's (src/db/counters.ts, `reads`).
// - What no step parts (`WriteNoise` — one place, one life with the rest): what a request writes whatever a step
//   did (a session row touched, an audit line), learned from base's second asks and taken off a step's rows by the
//   requests its window served; and the tables both versions write while no request runs (a worker's heartbeat). Taken
//   off when a write is counted, never later: a table already parted stays so.
import type { WrittenIn } from "../data/types.js";
import { requestName } from "../http-shape/pairing.js";
import type { Side } from "../types.js";
import type { DbCounters } from "./types.js";

/** Requests kept (method and template), tables kept per request: bounds, not expectations. */
const MAX_REQUESTS = 1000;
const MAX_TABLES = 100;
/**
 * Tables the databases differ on, kept: a bound, not an expectation. Past it a table is not dropped — every answer that
 * reads a table at all is told of the first write that did not fit (`overflow`): a table missing would be a false verdict.
 */
const MAX_PARTED = 1000;
/** Windows of steps kept with what was counted of them (each measured again until it ends): a bound, not an expectation. */
const MAX_WINDOWS = 200;
/** The longest step's words kept (they come from the compare screen's body). */
const MAX_STEP_WORDS = 300;
/** What a request writes whatever a step did is believed once seen alike this many times (one is a coincidence). */
const NOISE_SEEN = 2;

/** The rows each table grew by from `before` to `after` (cumulative counts per table); only the tables that grew. */
export function growth(
  before: Readonly<Record<string, number>>,
  after: Readonly<Record<string, number>>,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [table, n] of Object.entries(after)) {
    const d = n - (before[table] ?? 0);
    if (d > 0) out[table] = d;
  }
  return out;
}

/** The tables whose count grew from `before` to `after` (cumulative counts per table). */
export const grown = (
  before: Readonly<Record<string, number>>,
  after: Readonly<Record<string, number>>,
): string[] => Object.keys(growth(before, after));

/** Adds `items` to `set` while it has room. */
export function keep(set: Set<string>, items: Iterable<string>, max = MAX_TABLES): void {
  for (const t of items) if (set.size < max || set.has(t)) set.add(t);
}

/** Between a table's name and its kind of statement in a key of `opRows`. */
const KIND = "␟";
/** The table of a key of `opRows`. */
const tableOf = (key: string): string => key.split(KIND, 1)[0] ?? key;

/**
 * A version's rows written so far per table and kind of statement («expenses␟update»), the keys the pair counts
 * by; a table whose kinds the counters do not tell — under its name alone.
 */
export function opRows(c: DbCounters): Record<string, number> {
  if (!c.ops) return { ...c.rows };
  const out: Record<string, number> = {};
  for (const [table, kinds] of Object.entries(c.ops))
    for (const [op, n] of Object.entries(kinds)) if (n) out[`${table}${KIND}${op}`] = n;
  return out;
}

/** The rows of `rows` (keyed as `opRows`) written to the tables `tables`. */
export const ofTables = (
  rows: Readonly<Record<string, number>>,
  tables: ReadonlySet<string>,
): Record<string, number> =>
  Object.fromEntries(Object.entries(rows).filter(([k]) => tables.has(tableOf(k))));

/** What base's second asks taught of the tables each request reads, per method and path template. */
export class ReadBook {
  private readonly entries = new Map<string, Set<string>>();

  /** Base's request `asked` read `tables` when asked once more. */
  learn(asked: { method: string; path: string }, tables: readonly string[]): void {
    const key = requestName(asked);
    const e = this.entries.get(key) ?? new Set<string>();
    this.entries.delete(key);
    this.entries.set(key, e);
    if (this.entries.size > MAX_REQUESTS)
      this.entries.delete(this.entries.keys().next().value ?? "");
    keep(e, tables);
  }

  /** The tables known to be read by the requests `of` (one group of a pairing — base's side); null — none learned. */
  of(requests: readonly { method: string; path: string }[]): ReadonlySet<string> | null {
    const known = [...new Set(requests.map(requestName))]
      .map((k) => this.entries.get(k))
      .filter((e): e is Set<string> => e !== undefined);
    return known.length ? new Set(known.flatMap((e) => [...e])) : null;
  }
}

/** What one request was seen writing each time it was asked again: the least of each key — a habit, not a coincidence. */
interface Habit {
  seen: number;
  rows: Record<string, number>;
}

/** `h` seen writing `rows` once more. */
function seenAgain(h: Habit, rows: Readonly<Record<string, number>>): void {
  if (h.seen === 0) h.rows = { ...rows };
  else
    for (const k of Object.keys(h.rows)) {
      const n = Math.min(h.rows[k] ?? 0, rows[k] ?? 0);
      if (n > 0) h.rows[k] = n;
      else delete h.rows[k];
    }
  h.seen++;
}

const NONE: Readonly<Record<string, number>> = {};

/**
 * The writes no step parts, learned in one life of the databases. A request's own (`repeated`): the least it wrote
 * each time base asked it again alone — believed once seen NOISE_SEEN times, and a request not yet believed is taken to
 * write what every request asked again wrote (of NOISE_SEEN kinds or more: a session row a POST touches too). The app's
 * own work (`idled`): the tables both versions grew while no request ran.
 */
class WriteNoise {
  private readonly requests = new Map<string, Habit>();
  private readonly every: Habit = { seen: 0, rows: {} };
  private readonly kinds = new Set<string>();
  private readonly idle: Record<Side, Set<string>> = { base: new Set(), branch: new Set() };

  repeated(request: string, rows: Readonly<Record<string, number>>): void {
    let h = this.requests.get(request);
    if (!h && this.requests.size < MAX_REQUESTS) {
      h = { seen: 0, rows: {} };
      this.requests.set(request, h);
    }
    if (h) seenAgain(h, rows);
    seenAgain(this.every, rows);
    // Only whether NOISE_SEEN kinds were seen matters.
    if (this.kinds.size < NOISE_SEEN) this.kinds.add(request);
  }

  idled(side: Side, tables: Iterable<string>): void {
    keep(this.idle[side], tables);
  }

  /** What one ask of `request` writes whatever a step did. */
  private of(request: string): Readonly<Record<string, number>> {
    const h = this.requests.get(request);
    if (h && h.seen >= NOISE_SEEN) return h.rows;
    return this.kinds.size >= NOISE_SEEN ? this.every.rows : NONE;
  }

  /** `rows` (keyed as `opRows`) less what no step writes: the expected writes of the requests `served`, the app's own tables. */
  less(
    rows: Readonly<Record<string, number>>,
    served: Iterable<readonly [request: string, times: number]>,
  ): Record<string, number> {
    const expected: Record<string, number> = {};
    for (const [r, times] of served)
      for (const [k, n] of Object.entries(this.of(r))) expected[k] = (expected[k] ?? 0) + n * times;
    const out: Record<string, number> = {};
    for (const [k, n] of Object.entries(rows)) {
      const t = tableOf(k);
      if (this.idle.base.has(t) && this.idle.branch.has(t)) continue;
      const d = n - (expected[k] ?? 0);
      if (d > 0) out[k] = d;
    }
    return out;
  }
}

/** What parted a table: the write as its item says it, and when its step began — an answer from before shows both alike. */
interface Parting {
  write: WrittenIn;
  at: number;
}

const cut = (w: WrittenIn): WrittenIn => ({ side: w.side, step: w.step.slice(0, MAX_STEP_WORDS) });

/** Every kind of statement wrote as many rows in both versions. */
const even = (rows: Record<Side, Record<string, number>>): boolean =>
  [...new Set([...Object.keys(rows.base), ...Object.keys(rows.branch)])].every(
    (k) => (rows.base[k] ?? 0) === (rows.branch[k] ?? 0),
  );

/** How a write is counted (`PartedTables.wrote`). */
export interface WriteOptions {
  /** The requests the version served in the step's window: what each writes whatever a step did is not the step's. */
  served?: readonly { method: string; path: string }[];
  /** The step's window, measured from its start each time it is measured again: what was counted is counted once. */
  window?: string;
}

/**
 * The tables the pair's two databases differ on, kept for the pair (by its backend, past the observers a restart
 * replaces — the databases are the same) while its databases live: per table, the rows each version wrote there by
 * the person's steps per kind of statement, and the write that first made them differ; and what no step parts.
 */
export class PartedTables {
  private readonly tables = new Map<
    string,
    { rows: Record<Side, Record<string, number>>; first: Parting }
  >();
  private overflow: Parting | null = null;
  private readonly windows = new Map<string, Record<string, number>>();
  private noise = new WriteNoise();

  /** `life` — the pair's databases' (`dbLife`). */
  constructor(private life: number | undefined) {}

  /** The pair's databases are of `life` now: another life forgets every write, and what was learned of noise. */
  living(life: number | undefined): void {
    if (life === this.life) return;
    this.life = life;
    this.tables.clear();
    this.overflow = null;
    this.windows.clear();
    this.noise = new WriteNoise();
  }

  /** `at` is of the databases' present life — not before they got their data anew. */
  private alive(at: number): boolean {
    return this.life === undefined || at >= this.life;
  }

  /** Base's `request`, asked again alone at `at`, wrote `rows` (keyed as `opRows`): what it writes whatever a step did. */
  repeated(request: { method: string; path: string }, rows: Record<string, number>, at: number) {
    if (this.alive(at)) this.noise.repeated(requestName(request), rows);
  }

  /** `side`'s database grew `tables` over an idle stretch begun at `at`: the app's own work, if both versions' does. */
  idled(side: Side, tables: Iterable<string>, at: number): void {
    if (this.alive(at)) this.noise.idled(side, tables);
  }

  /**
   * `side` wrote `rows` (keyed as `opRows`) by a step begun at `at`; `by` — the write as its item says it, per table.
   * Says whether a table parted or came even — what the answers read so far are told may be otherwise now. A step begun
   * before the databases' life wrote to data that is gone.
   */
  wrote(
    side: Side,
    rows: Readonly<Record<string, number>>,
    by: (table: string) => WrittenIn,
    at: number,
    { served = [], window }: WriteOptions = {},
  ): boolean {
    const less = this.lessNoise(rows, served, at);
    if (!less) return false;
    const mine = window === undefined ? less : this.fresh(window, less);
    const byTable = new Map<string, Record<string, number>>();
    for (const [k, n] of Object.entries(mine)) {
      const t = tableOf(k);
      byTable.set(t, { ...byTable.get(t), [k]: n });
    }
    let moved = false;
    for (const [table, kinds] of byTable) {
      const e = this.tables.get(table);
      if (e) {
        for (const [k, n] of Object.entries(kinds)) e.rows[side][k] = (e.rows[side][k] ?? 0) + n;
        if (!even(e.rows)) continue;
        this.tables.delete(table);
        moved = true;
      } else if (this.tables.size < MAX_PARTED) {
        const rows: Record<Side, Record<string, number>> = { base: {}, branch: {} };
        rows[side] = kinds;
        this.tables.set(table, { rows, first: { write: cut(by(table)), at } });
        moved = true;
      } else if (!this.overflow) {
        this.overflow = { write: cut(by(table)), at };
        moved = true;
      }
    }
    return moved;
  }

  /**
   * What a step begun at `at` wrote itself, per table — `rows` (keyed as `opRows`) less what no
   * step writes, as `wrote` takes it off; none for a step begun before the databases' life (its rows are gone).
   */
  stepRows(
    rows: Readonly<Record<string, number>>,
    served: readonly { method: string; path: string }[],
    at: number,
  ): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [k, n] of Object.entries(this.lessNoise(rows, served, at) ?? {}))
      out[tableOf(k)] = (out[tableOf(k)] ?? 0) + n;
    return out;
  }

  /** `rows` less what no step writes (the requests `served` in the step's window); null — a step begun before the databases' life. */
  private lessNoise(
    rows: Readonly<Record<string, number>>,
    served: readonly { method: string; path: string }[],
    at: number,
  ): Record<string, number> | null {
    return this.alive(at)
      ? this.noise.less(
          rows,
          served.map((r) => [requestName(r), 1] as const),
        )
      : null;
  }

  /**
   * `rows` (keyed as `opRows`) that grew while a version served `served` (`requestName` → how many times), less what is learned
   * by now that no step writes: what is left somebody wrote (data-ledger.ts).
   */
  written(
    rows: Readonly<Record<string, number>>,
    served: ReadonlyMap<string, number>,
  ): Record<string, number> {
    return this.noise.less(rows, served);
  }

  /** What of `rows` — the window's, measured from its start — an earlier measure of it did not count yet. */
  private fresh(window: string, rows: Readonly<Record<string, number>>): Record<string, number> {
    const had = this.windows.get(window) ?? {};
    const counted = { ...had };
    const out: Record<string, number> = {};
    for (const [k, n] of Object.entries(rows)) {
      const d = n - (had[k] ?? 0);
      if (!(d > 0)) continue;
      out[k] = d;
      counted[k] = n;
    }
    this.windows.delete(window);
    this.windows.set(window, counted);
    if (this.windows.size > MAX_WINDOWS)
      this.windows.delete(this.windows.keys().next().value ?? "");
    return out;
  }

  /**
   * The write that parted the earliest a table of `tables` (those a request reads) the databases differ on, that an
   * answer begun at `t0` came after; none — no such table, or nothing is known of what the request reads.
   */
  readBy(tables: ReadonlySet<string> | null, t0: number): WrittenIn | undefined {
    if (!tables?.size) return undefined;
    let found: Parting | undefined;
    for (const t of tables) {
      const p = this.tables.get(t)?.first;
      if (p && p.at <= t0 && (!found || p.at < found.at)) found = p;
    }
    if (found) return found.write;
    return this.overflow && this.overflow.at <= t0 ? this.overflow.write : undefined;
  }
}
