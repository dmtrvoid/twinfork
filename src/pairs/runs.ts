// The step runs of the pairs' versions, by a key of the version (`hash:side`). The order
// lives here alone: a new run of a version cuts the one going short and begins only once it has
// ended — the old run's last word never lands on the steps of the next one; a stop, a removal and
// the keeper going down cut runs short and wait for them to end.
// No git, no processes: what a run does is the caller's.

/** `p` settled within `ms`: true, or false once that time is up (`p` goes on). */
export async function within(p: Promise<unknown>, ms: number): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), ms);
  });
  try {
    return await Promise.race([
      p.then(
        () => true as const,
        () => true as const,
      ),
      late,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export class VersionRuns {
  /** The abort of the last run of each key, until it ends. */
  private readonly aborts = new Map<string, AbortController>();
  /** The last run of each key until it ends: it waits for the one it replaced, so waiting for it is waiting for all. */
  private readonly runs = new Map<string, Promise<void>>();
  private closed = false;

  /**
   * Run `fn` for `key`: the run going for it is cut short, and `fn` begins once that one has ended
   * — and not at all if it is cut short itself meanwhile. Nothing after `close()`.
   */
  start(key: string, fn: (signal: AbortSignal) => Promise<void>): Promise<void> {
    if (this.closed) return Promise.resolve();
    this.aborts.get(key)?.abort();
    const ctl = new AbortController();
    this.aborts.set(key, ctl);
    const before = this.runs.get(key);
    const run: Promise<void> = (async () => {
      await before?.catch(() => {});
      if (!ctl.signal.aborted) await fn(ctl.signal);
    })().finally(() => {
      if (this.aborts.get(key) === ctl) this.aborts.delete(key);
      if (this.runs.get(key) === run) this.runs.delete(key);
    });
    this.runs.set(key, run);
    return run;
  }

  /** A run of `key` has begun and not ended (cut short or not). */
  going(key: string): boolean {
    return this.runs.has(key);
  }

  /** Cut the runs of `keys` short; resolves once they have ended. */
  async end(keys: string[]): Promise<void> {
    for (const key of keys) this.aborts.get(key)?.abort();
    await Promise.allSettled(keys.map((key) => this.runs.get(key)));
  }

  /** Cut every run short; true — all ended within `graceMs`, false — some still go on. */
  endAll(graceMs: number): Promise<boolean> {
    for (const ctl of this.aborts.values()) ctl.abort();
    return within(Promise.allSettled([...this.runs.values()]), graceMs);
  }

  /** No new run from now on: the ones `endAll` waits for are all there are. */
  close() {
    this.closed = true;
  }
}
