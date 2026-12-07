// The life of a «run all» replay, with no HTTP in it: `twinfork replay` creates a run, the
// compare screen of the pair takes it (the first ack wins), plays it and posts the verdict,
// and the command long-polls until it is done. In memory, per daemon: a run lives minutes,
// and the daemon is one process per repository.
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { REPLAY_HUB_POLL_MS, RUN_TTL_MS } from "../text/rules.js";
import type { ReplayResult, ReplayState, ReplayView } from "./replay-types.js";

/** The screen's verdict, as the route validates it. */
export const ResultSchema: z.ZodType<ReplayResult> = z.object({
  results: z.array(
    z.object({
      name: z.string(),
      ok: z.boolean(),
      steps: z.number().int().min(0),
      stoppedAt: z.number().int().min(0).optional(),
      detail: z.string().optional(),
      ms: z.number().min(0),
      cancelled: z.literal(true).optional(),
      reached: z.object({ at: z.number().int().min(0), detail: z.string() }).optional(),
    }),
  ),
  entries: z.object({ total: z.number().int().min(0), added: z.number().int().min(0) }),
});

interface Replay {
  id: string;
  hash: string;
  state: ReplayState;
  startedAt: number;
  result?: ReplayResult;
  waiters: Set<() => void>;
}

export interface ReplayHubOptions {
  /** The clock for the time to live of a run (Date.now by default). */
  now?: () => number;
  ttlMs?: number;
  /** Longest wait of one long poll. */
  pollMs?: number;
  newId?: () => string;
}

const viewOf = (r: Replay): ReplayView => ({ id: r.id, state: r.state, ...(r.result ?? {}) });

export class ReplayHub {
  private runs = new Map<string, Replay>();
  private now: () => number;
  private ttlMs: number;
  private pollMs: number;
  private newId: () => string;

  constructor(opts: ReplayHubOptions = {}) {
    this.now = opts.now ?? Date.now;
    this.ttlMs = opts.ttlMs ?? RUN_TTL_MS;
    this.pollMs = opts.pollMs ?? REPLAY_HUB_POLL_MS;
    this.newId = opts.newId ?? (() => randomUUID().slice(0, 8));
  }

  /** A run of the pair `hash`, waiting for a screen to take it. */
  create(hash: string): ReplayView {
    this.forget();
    const run: Replay = {
      id: this.newId(),
      hash,
      state: "waiting-screen",
      startedAt: this.now(),
      waiters: new Set(),
    };
    this.runs.set(run.id, run);
    return viewOf(run);
  }

  /** The newest run of the pair that no screen has taken yet (a screen opened late asks). */
  pending(hash: string): { id: string } | null {
    this.forget();
    const waiting = [...this.runs.values()]
      .filter((r) => r.hash === hash && r.state === "waiting-screen")
      .sort((a, b) => b.startedAt - a.startedAt)[0];
    return waiting ? { id: waiting.id } : null;
  }

  /** The run, or undefined when it is not this pair's or has expired. */
  get(hash: string, id: string): ReplayView | undefined {
    const run = this.find(hash, id);
    return run ? viewOf(run) : undefined;
  }

  /** A screen takes the run; only the first one gets `true`. Undefined for an unknown run. */
  ack(hash: string, id: string): boolean | undefined {
    const run = this.find(hash, id);
    if (!run) return undefined;
    const accepted = run.state === "waiting-screen";
    if (accepted) this.settle(run, "running");
    return accepted;
  }

  /** The screen's verdict: the run is done. False for an unknown run. */
  finish(hash: string, id: string, result: ReplayResult): boolean {
    const run = this.find(hash, id);
    if (!run) return false;
    run.result = result;
    this.settle(run, "done");
    return true;
  }

  /**
   * Long poll: resolves once the run's state changes, or after `pollMs` unchanged; at once
   * when it is done or unknown. `signal` ends the wait early (the client went away). The
   * caller then reads the run with `get`.
   */
  async wait(hash: string, id: string, signal?: AbortSignal): Promise<void> {
    const run = this.find(hash, id);
    if (!run) return;
    if (run.state !== "done" && !signal?.aborted) {
      await new Promise<void>((resolve) => {
        const done = () => {
          clearTimeout(timer);
          signal?.removeEventListener("abort", done);
          run.waiters.delete(done);
          resolve();
        };
        const timer = setTimeout(done, this.pollMs);
        run.waiters.add(done);
        signal?.addEventListener("abort", done);
      });
    }
  }

  private find(hash: string, id: string): Replay | undefined {
    this.forget();
    const run = this.runs.get(id);
    return run && run.hash === hash ? run : undefined;
  }

  private forget() {
    const now = this.now();
    for (const [id, r] of this.runs) if (now - r.startedAt > this.ttlMs) this.runs.delete(id);
  }

  private settle(r: Replay, state: ReplayState) {
    r.state = state;
    for (const w of [...r.waiters]) w();
  }
}
