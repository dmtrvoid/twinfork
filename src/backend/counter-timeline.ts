// The database counters of one version over time, and an action's database work out of them: the
// one place of the rules of the counter scale and the database delta of a version. It never looks at a clock or sets a timer: the
// observer reads the counters when it sees fit and records here what it read and when.
//
// Counters are cumulative, so an action's database work is a difference of two samples. The
// observer takes one whenever the version goes from idle to busy (its first in-flight request
// starts), shortly after it goes back to idle, and every so often while it stays idle.
//
// The database counts every connection — the app's background work (a worker, a poller, a
// stream handler) moves the counters with no request in flight. Postgres has no per-client
// statement counts, so the background is measured between idle samples and its share of the
// action's span is subtracted.
//
// The counters are the version's, not a request's — an action's delta is its window's work
// only when no other request of the version ran between the two samples, and the samples were read
// back before the window's first request started (the opening one) and before the version's next
// request started (the closing one). Otherwise the action is not measured: under load the two
// versions' requests drift apart, and a neighbour's statements counted without its call made
// «DB queries N → 2N» out of a branch that never touched the backend.
//
// One set of requests for the delta and for what N+1 divides it by: the window's requests that can
// reach the database bound the samples, and its API calls among them are counted here too.

import { isNoise } from "../http-shape/pairing.js";
import {
  BACKGROUND_MIN_STRETCHES,
  BACKGROUND_SPAN_MS,
  FIRST_SAMPLE_SLACK_MS,
} from "../text/rules.js";
import { grown, growth, opRows } from "./tables.js";
import type { DbCounters, DbDelta, Trace } from "./types.js";

/** Samples kept per version: far more than the background's span and any window reach back to. */
const MAX_SAMPLES = 500;

/** One read of a version's counters. */
export interface Sample {
  /** When the read was issued. */
  at: number;
  counters: DbCounters;
  /** No request was in flight when the read was issued… */
  idle: boolean;
  /** …and how many requests had started by then: two idle samples with the same count bound an idle stretch. */
  starts: number;
  /** When the read came back — the counters are of some moment between `at` and this. */
  done: number;
}

/** Why an action of a version that has counters has no database delta. */
export type Unmeasured =
  /** No sample was read back before the window's first request (nor, for the very first action, taken close to it). */
  | "no-opening"
  /** An earlier request of the version still ran after the opening sample: its statements would be in the delta. */
  | "earlier-request"
  /** No sample at or after the window's last answer could be read. */
  | "no-closing"
  /** A later request of the version had started before the closing sample was read back. */
  | "later-request"
  /** A second ask of base's request (noise by experience) ran between the two samples. */
  | "repeat";

/** When a request the page did not make ran (a second ask): `end` Infinity while it runs. */
export interface Span {
  t0: number;
  end: number;
}

/** The database work of one version in one window, or why it could not be measured. */
export type WindowDelta = DbDelta | { unmeasured: Unmeasured };

/**
 * A version's request is its window's when it started from the window's start to its end, both in:
 * one rule for the window's findings, its data requests (src/backend/observer.ts) and its database work.
 */
export const inWindow =
  (w: { t0: number; t1: number }) =>
  (t: { t0: number }): boolean =>
    t.t0 >= w.t0 && t.t0 <= w.t1;

/** A request that can put work into the version's database: an answer, not a file or a stream. */
export const reaches = (t: Trace) => !t.stream && !isNoise(t);
/** An API call: a JSON answer that is not a file (the source maps the agent fetches are JSON). */
const isCall = (t: Trace) => t.shape !== null && !isNoise(t);

export class CounterTimeline {
  private readonly samples: Sample[] = [];
  /** Requests in flight, streams not counted. */
  private inflight = 0;
  /** Requests started so far. */
  private starts = 0;

  /** `idleSampleMs` — how often the observer reads an idle version: the background is learned from two of those. */
  constructor(private readonly idleSampleMs: number) {}

  /** Requests started so far (a request asked again counts): none started between two reads of it — none ran. */
  get started(): number {
    return this.starts;
  }

  /** A request reached the proxy. True — the version has just gone busy: a sample is due. */
  busy(): boolean {
    this.starts++;
    this.inflight++;
    return this.inflight === 1;
  }

  /** A request ended, or turned out to be a stream. True — the version is idle now. */
  idle(): boolean {
    this.inflight = Math.max(0, this.inflight - 1);
    return this.inflight === 0;
  }

  /** No request in flight now. */
  get isIdle(): boolean {
    return this.inflight === 0;
  }

  /**
   * A read of the counters issued at `at`: the version's state at that moment goes with it. Call the
   * result with what the read gave and when it came back; a read that failed is never recorded.
   */
  sample(at: number): (counters: DbCounters, done: number) => void {
    const { inflight, starts } = this;
    return (counters, done) => {
      // Reads finish out of order now and then; the list stays sorted by when they started.
      let i = this.samples.length;
      while (i > 0 && (this.samples[i - 1]?.at ?? 0) > at) i--;
      this.samples.splice(i, 0, { at, counters, idle: inflight === 0, starts, done });
      if (this.samples.length > MAX_SAMPLES) this.samples.shift();
    };
  }

  /** The latest sample. */
  get last(): Sample | undefined {
    return this.samples.at(-1);
  }

  /** The first sample taken at or after `t`. */
  after(t: number): Sample | undefined {
    return this.samples.find((s) => s.at >= t);
  }

  /**
   * The version's database work in its window `w`. `all` — the version's requests the observer
   * keeps (the window's and its neighbours'); `closing(t)` — the first sample taken at or after `t`,
   * which the caller waits for or reads (undefined — none could be had). `asked` — the version's second
   * asks (noise by experience): not the page's, so not the window's — one that ran between the two
   * samples leaves the window unmeasured, as a neighbour's request would.
   */
  async delta(
    w: { t0: number; t1: number },
    all: readonly Trace[],
    closing: (t: number) => Promise<Sample | undefined>,
    asked: readonly Span[] = [],
  ): Promise<WindowDelta> {
    const traces = all.filter(inWindow(w));
    const calls = traces.filter(isCall).length;
    // The requests whose work the database can hold: answers (a stream's end is not the action's),
    // not static files or the dev server's own (a module or a source map is no database work).
    const work = traces.filter(reaches);
    // No such request, no database work through the app: nothing to wait for.
    if (!work.length) return { queries: 0, writes: {}, calls };
    const first = Math.min(...work.map((t) => t.t0));
    const lastEnd = Math.max(...work.map((t) => t.t0 + t.ms));
    // The version's other requests: the latest end before the window, the first start after.
    const before = Math.max(
      0,
      ...all.filter((t) => t.t0 < w.t0 && reaches(t)).map((t) => t.t0 + t.ms),
    );
    const next = Math.min(...all.filter((t) => t.t0 > w.t1 && reaches(t)).map((t) => t.t0));

    // The opening sample: the last one taken by the window's start and read back before its first
    // request — or, for the very first action, the baseline read a moment after that request.
    const earlier = this.samples.filter((s) => s.at <= w.t0);
    const start = earlier.length
      ? earlier.reverse().find((s) => s.done <= first)
      : this.samples.find((s) => s.at <= first + FIRST_SAMPLE_SLACK_MS);
    if (!start) return { unmeasured: "no-opening" };
    if (start.at < before) return { unmeasured: "earlier-request" };
    const end = await closing(lastEnd);
    if (!end) return { unmeasured: "no-closing" };
    if (end.done >= next) return { unmeasured: "later-request" };
    if (asked.some((s) => s.t0 < end.done && s.end > start.at)) return { unmeasured: "repeat" };

    const bg = this.background(end.at);
    const span = end.at - start.at;
    const less = (d: number, rate: number | undefined) =>
      Math.max(0, d - Math.round((rate ?? 0) * span));
    const writes: Record<string, number> = {};
    for (const [table, n] of Object.entries(end.counters.rows)) {
      const d = less(n - (start.counters.rows[table] ?? 0), bg.rows[table]);
      if (d > 0) writes[table] = d;
    }
    return { queries: less(end.counters.calls - start.counters.calls, bg.calls), writes, calls };
  }

  /**
   * The rows the version wrote in its window `w` (a step done in it only) per table and
   * kind of statement (tables.ts `opRows`) — what grew from the last sample read back by the window's start to the
   * first one taken at or after its end (`closing`, as for `delta`). Not that measure: whatever else wrote meanwhile
   * counts too (a neighbour, the background) — what no step parts is the pair's to take off (tables.ts, `WriteNoise`).
   * {} — not known.
   */
  async written(
    w: { t0: number; t1: number },
    closing: (t: number) => Promise<Sample | undefined>,
  ): Promise<Record<string, number>> {
    return (await this.grew(w, closing)) ?? {};
  }

  /** `written`, with «not known» said: null — no sample read back by the span's start, or none at or after its end. */
  async grew(
    w: { t0: number; t1: number },
    closing: (t: number) => Promise<Sample | undefined>,
  ): Promise<Record<string, number> | null> {
    const start = [...this.samples].reverse().find((s) => s.at <= w.t0 && s.done <= w.t0);
    if (!start) return null;
    const end = await closing(w.t1);
    return end ? growth(opRows(start.counters), opRows(end.counters)) : null;
  }

  /**
   * The idle stretches the samples kept (as `background` takes them: two consecutive samples,
   * both idle, no request started between them), when each began and the tables that grew over it — the app's own work,
   * a worker's heartbeat, a job from a queue. Kept by the pair for the databases' life, not here (tables.ts).
   */
  idleStretches(): Array<{ at: number; tables: string[] }> {
    const out: Array<{ at: number; tables: string[] }> = [];
    for (let i = 1; i < this.samples.length; i++) {
      const a = this.samples[i - 1];
      const b = this.samples[i];
      if (!a || !b || !a.idle || !b.idle || a.starts !== b.starts) continue;
      const tables = grown(a.counters.rows, b.counters.rows);
      if (tables.length) out.push({ at: a.at, tables });
    }
    return out;
  }

  /**
   * The database's own pace while no request was in flight: statements and rows per
   * millisecond over the idle stretches — two consecutive samples, both idle, no request started
   * between them — of the BACKGROUND_SPAN_MS before `until`. Zero until BACKGROUND_MIN_STRETCHES
   * idle reads' worth was seen. A stretch that ends at a request's first sample is not idle: the
   * read may trail the request's first statements.
   */
  private background(until: number): { calls: number; rows: Record<string, number> } {
    let ms = 0;
    let calls = 0;
    const rows: Record<string, number> = {};
    for (let i = 1; i < this.samples.length; i++) {
      const a = this.samples[i - 1];
      const b = this.samples[i];
      if (!a || !b || b.at > until || a.at < until - BACKGROUND_SPAN_MS) continue;
      if (!a.idle || !b.idle || a.starts !== b.starts) continue;
      ms += b.at - a.at;
      calls += Math.max(0, b.counters.calls - a.counters.calls);
      for (const [table, n] of Object.entries(b.counters.rows)) {
        const d = n - (a.counters.rows[table] ?? 0);
        if (d > 0) rows[table] = (rows[table] ?? 0) + d;
      }
    }
    if (ms < BACKGROUND_MIN_STRETCHES * this.idleSampleMs) return { calls: 0, rows: {} };
    for (const t of Object.keys(rows)) rows[t] = (rows[t] ?? 0) / ms;
    return { calls: calls / ms, rows };
  }
}
