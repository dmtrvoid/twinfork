// Base's second asks (noise by experience): the safe requests of the page wait here
// until base has had no request in flight for REPEAT_QUIET_MS — after the action's closing sample —
// and are then asked again one by one, each counted as base's request in flight, so the counters are
// read around it and its statements are no action's (src/backend/counter-timeline.ts, `asked`).
// Nothing waits for them but the findings and the data requests of the window they belong to.
// The check of a request only the branch made — base asked the same GET — goes the same way
// (`check`), its answer to who asked, nothing learned of it.
import { isNoise } from "../http-shape/pairing.js";
import { REPEAT_QUIET_MS } from "../text/rules.js";
import type { Span } from "./counter-timeline.js";
import type { AskAgain, Reanswer, Trace } from "./types.js";

/** Second asks waiting at most; a page that asks more meanwhile has the rest of them dropped. */
const MAX_WAITING = 50;
/** Spans of second asks kept: far more than the windows that look back at them. */
const MAX_SPANS = 500;

/** What the second asks need of the version's observer. */
export interface RepeatsHost {
  /** No request of the version in flight. */
  idle(): boolean;
  /** A second ask starts / ended: the version's request in flight, as the proxy's are. */
  started(t0: number): void;
  ended(): void;
  /** A request the page did not make is asked of the version. */
  asked?(request: { method: string; path: string }): void;
  /** Base answered `trace`'s request `again` when asked once more. */
  learn(trace: Trace, again: Reanswer): void;
}

interface Waiting {
  trace: Trace;
  again: AskAgain;
  /** What becomes of the answer (null — none): a second ask's is learned, a check's goes to who asked. */
  took: (answer: Reanswer | null) => void;
  done: () => void;
  finished: Promise<void>;
}

/** A second ask that ran or runs, and of which request. */
export interface Asked extends Span {
  method: string;
  path: string;
}

export class Repeats {
  private waiting: Waiting[] = [];
  /** The ask running now, if any. */
  private running: Waiting | null = null;
  private timer: NodeJS.Timeout | undefined;
  private readonly asked: Asked[] = [];

  constructor(
    private readonly host: RepeatsHost,
    private readonly quietMs = REPEAT_QUIET_MS,
  ) {}

  /** The request of `trace` is to be asked again. */
  add(trace: Trace, again: AskAgain): void {
    this.wait(trace, again, (answer) => {
      if (answer) this.host.learn(trace, answer);
    });
  }

  /**
   * Base is to be asked `ask` — the branch's request `trace`, one base never made — as its second
   * asks are (once quiet, counted in flight), but nothing is learned of it: base's answer goes back. Null — no answer
   * (failed, or not asked before the end, or too many waiting).
   */
  check(trace: Trace, ask: AskAgain): Promise<Reanswer | null> {
    return new Promise((resolve) => {
      if (!this.wait(trace, ask, resolve)) resolve(null);
    });
  }

  /** Queued; false — too many waiting. */
  private wait(trace: Trace, again: AskAgain, took: Waiting["took"]): boolean {
    if (this.waiting.length >= MAX_WAITING) return false;
    let done = () => {};
    const finished = new Promise<void>((r) => {
      done = r;
    });
    this.waiting.push({ trace, again, took, done, finished });
    if (this.host.idle()) this.quiet();
    return true;
  }

  /**
   * A request of base's second open of a page runs now, by the page's own doing: nothing waits for it or
   * learns of it, but it is base's request in flight and its statements are no action's (`spans`), as a second ask's. The
   * result says it ended; said again, nothing.
   */
  aside(method: string, path: string): () => void {
    // A file of the page reaches no database: hundreds of them would push the requests that do out of `asked`.
    if (isNoise({ path })) return () => {};
    this.busy();
    const span = this.note(method, path);
    return () => {
      if (span.end !== Number.POSITIVE_INFINITY) return;
      span.end = Date.now();
      this.host.ended();
    };
  }

  private note(method: string, path: string): Asked {
    const span = { t0: Date.now(), end: Number.POSITIVE_INFINITY, method, path };
    this.asked.push(span);
    if (this.asked.length > MAX_SPANS) this.asked.shift();
    this.host.started(span.t0);
    this.host.asked?.({ method, path });
    return span;
  }

  /** The version has gone idle: the waiting asks go after the quiet. */
  quiet(): void {
    clearTimeout(this.timer);
    if (!this.waiting.length) return;
    this.timer = setTimeout(() => void this.run(), this.quietMs);
    this.timer.unref();
  }

  /** A request of the page started: the quiet starts over when it ends. */
  busy(): void {
    clearTimeout(this.timer);
  }

  /** Second asks that ran or run: the counters' windows are measured around them. */
  spans(): readonly Asked[] {
    return this.asked;
  }

  /**
   * The second asks of the requests `of` picks are done — or `ms` passed. Those of requests
   * that end while this waits too: a page's requests end in any order, and whoever asks reads them right after.
   */
  async settled(of: (t: Trace) => boolean, ms: number): Promise<void> {
    const mine = () =>
      [...this.waiting, ...(this.running ? [this.running] : [])].filter((x) => of(x.trace));
    if (!mine().length) return;
    let over = false;
    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<void>((r) => {
      timer = setTimeout(() => {
        over = true;
        r();
      }, ms);
    });
    for (let now = mine(); now.length && !over; now = mine()) {
      await Promise.race([Promise.all(now.map((x) => x.finished)), deadline]);
    }
    clearTimeout(timer);
  }

  /** Nothing more is asked; whoever waits stops waiting. */
  dispose(): void {
    clearTimeout(this.timer);
    for (const x of this.waiting.splice(0)) {
      x.took(null);
      x.done();
    }
  }

  private async run(): Promise<void> {
    while (!this.running && this.host.idle()) {
      const next = this.waiting.shift();
      if (!next) return;
      this.running = next;
      const span = this.note(next.trace.method, next.trace.path);
      let answer: Reanswer | null = null;
      try {
        answer = await next.again();
      } catch {
        answer = null;
      }
      span.end = Date.now();
      this.running = null;
      this.host.ended();
      try {
        next.took(answer);
      } finally {
        next.done();
      }
    }
  }
}
