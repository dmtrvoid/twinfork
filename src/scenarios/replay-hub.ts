// The life of a «run all» replay, with no HTTP in it: `twinfork replay` creates a run, the
// compare screen of the pair takes it (the first ack wins), plays it and posts the verdict,
// and the command long-polls until it is done. In memory, per daemon: a run lives minutes,
// and the daemon is one process per repository.
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { ByCode } from "../compare/look-entry.js";
import type { PlayItem } from "../compare/replay.js";
import { REPLAY_HUB_POLL_MS, RUN_TTL_MS } from "../text/rules.js";
import type { ReplayResult, ReplayState, ReplayView } from "./replay-types.js";

/** The screen's verdict, as the route validates it. */
/** An element as the page names it, and what the list calls it (`ByCode`): the screen's own word, printed for the agent. */
const ByCodeSchema: z.ZodType<ByCode> = z.looseObject({ entry: z.string(), label: z.string() });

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
      unchecked: z.string().optional(),
      reached: z.object({ at: z.number().int().min(0), detail: z.string() }).optional(),
      texts: z.array(z.object({ path: z.string(), lines: z.number().int().min(1) })).optional(),
      logs: z.array(z.object({ service: z.string(), lines: z.number().int().min(1) })).optional(),
      byCode: ByCodeSchema.optional(),
      looks: z
        .array(
          z.object({
            name: z.string(),
            found: z.boolean(),
            hidden: z.literal(true).optional(),
            byCode: ByCodeSchema.optional(),
            apart: z.string().optional(),
          }),
        )
        .optional(),
    }),
  ),
  entries: z.object({ total: z.number().int().min(0), added: z.number().int().min(0) }).optional(),
});

interface Replay {
  id: string;
  hash: string;
  state: ReplayState;
  startedAt: number;
  result?: ReplayResult;
  waiters: Set<() => void>;
  /** What to play when the CLI brought it (the reasons' scenarios); absent — the pair's scenario files. */
  items?: PlayItem[];
  /** Whether it is still to be played, asked as a screen comes for it; absent — always. */
  wanted?: () => boolean;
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

  /**
   * A run of the pair `hash`, waiting for a screen to take it — for minutes, and by then it may be wanted no more: `wanted` is
   * asked as a screen comes, and a run nobody wants is gone.
   */
  create(hash: string, items?: PlayItem[], wanted?: () => boolean): ReplayView {
    this.forget();
    const run: Replay = {
      id: this.newId(),
      hash,
      state: "waiting-screen",
      startedAt: this.now(),
      waiters: new Set(),
      ...(items?.length ? { items } : {}),
      ...(wanted ? { wanted } : {}),
    };
    this.runs.set(run.id, run);
    return viewOf(run);
  }

  /**
   * The newest run of the pair that no screen has taken yet (a screen opened late asks); `ways` — it brought what to play, the ways
   * of an agent's telling: those can be tried without the compare screen (way-check.ts).
   */
  pending(hash: string): { id: string; ways?: true } | null {
    this.forget();
    const waiting = [...this.runs.values()]
      .filter((r) => r.hash === hash && r.state === "waiting-screen" && this.stillWanted(r))
      .sort((a, b) => b.startedAt - a.startedAt)[0];
    return waiting ? { id: waiting.id, ...(waiting.items ? { ways: true } : {}) } : null;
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
    const accepted = run.state === "waiting-screen" && this.stillWanted(run);
    if (accepted) this.settle(run, "running");
    return accepted;
  }

  /** The command gave up before any screen took the run: it is gone. False — a screen has it, or it is unknown. */
  cancel(hash: string, id: string): boolean {
    const run = this.find(hash, id);
    if (run?.state !== "waiting-screen") return false;
    this.drop(run);
    return true;
  }

  /** What the run plays: the items the CLI brought, or undefined — the pair's scenario files. */
  items(hash: string, id: string): PlayItem[] | undefined {
    return this.find(hash, id)?.items;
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

  private stillWanted(run: Replay): boolean {
    if (run.wanted?.() ?? true) return true;
    this.drop(run);
    return false;
  }

  private drop(run: Replay) {
    this.runs.delete(run.id);
    for (const done of [...run.waiters]) done();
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
