// The shapes of a «run all» replay on the wire: what the compare screen posts as its verdict
// and what the daemon answers for a run. Pure types, shared by the daemon (replay-hub.ts),
// the CLI (replay-cli.ts) and the portal's keeper client.

export type ReplayState = "waiting-screen" | "running" | "done";

/** How one scenario of a queue ended; also one line of `twinfork replay`. */
export interface ResultLine {
  name: string;
  ok: boolean;
  steps: number;
  /** Step number, 1-based; 0 — the start page did not open. */
  stoppedAt?: number;
  detail?: string;
  ms: number;
  /** The person pressed «Stop» or took over. */
  cancelled?: true;
  /**
   * The scenario reached the branch's change at step `at` (1-based): the branch did it, base has no such element or
   * option — `ok` is true, the scenario did what it was written for.
   */
  reached?: { at: number; detail: string };
}

/** What the compare screen reports when it has played every scenario. */
export interface ReplayResult {
  results: ResultLine[];
  entries: { total: number; added: number };
}

/** The daemon's answer for a replay run. */
export interface ReplayView {
  id: string;
  state: ReplayState;
  results?: ReplayResult["results"];
  entries?: ReplayResult["entries"];
}
