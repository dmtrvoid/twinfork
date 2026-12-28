// The shapes of a «run all» replay on the wire: what the compare screen posts as its verdict
// and what the daemon answers for a run. Types and one question to them, shared by the daemon (replay-hub.ts),
// the CLI (replay-cli.ts) and the portal's keeper client.

import type { ByCode } from "../compare/look-entry.js";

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
   * It was not checked, and why: played where nothing may be written (the panel that gets the review ready), the way came to what
   * only the person's screen does. Neither a success nor a failure: `ok` is false, and nothing is wrong with the scenario.
   */
  unchecked?: string;
  /**
   * The scenario reached the branch's change at step `at` (1-based): the branch did it, base has no such element or
   * option — `ok` is true, the scenario did what it was written for.
   */
  reached?: { at: number; detail: string };
  /** The way ended at the server's answers in text, and the versions' differ: how many lines, by the request's path. */
  texts?: { path: string; lines: number }[];
  /** The services' log tells the versions apart: how many lines, by service. */
  logs?: { service: string; lines: number }[];
  /** The place it is shown by is its own code's: the words it was named by are on no page (`PlayItem.code`). */
  byCode?: ByCode;
  /**
   * The elements the run asked to look for where the steps end (`PlayItem.looks`), and whether the person sees each; `hidden` —
   * it is in the page, under something of the page or in a closed box. `byCode` — not found by its words, and there is what its own
   * code made there: the element as the page names it; the person sees it, unless `hidden`. `apart` — not looked for: base is on
   * another page than the branch, and where each stands.
   */
  looks?: { name: string; found: boolean; hidden?: true; byCode?: ByCode; apart?: string }[];
}

/** The versions differ in what no page shows: an answer in text, a line of a log. */
export const offPage = (line: ResultLine | undefined): boolean => !!line?.texts || !!line?.logs;

/** What the compare screen reports when it has played every scenario. */
export interface ReplayResult {
  results: ResultLine[];
  /** The list recounted; absent — played where there is no list. */
  entries?: { total: number; added: number };
}

/** The daemon's answer for a replay run. */
export interface ReplayView {
  id: string;
  state: ReplayState;
  results?: ReplayResult["results"];
  entries?: ReplayResult["entries"];
}
