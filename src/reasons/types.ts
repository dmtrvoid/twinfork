// The branch told as reasons: one reason — one change a person accepts or rejects, the pieces of the diff it is made of,
// and where in the app it shows. Written by the branch's agent or by a model reading the diff; Twinfork checks it.
import type { Anchor } from "../compare/anchor.js";
import type { ScreenSaid } from "../compare/lone.js";
import type { Step } from "../compare/steps.js";
import type { Cannot } from "./cannot.js";

/** A piece of the diff: a new file whole, or one run of changed lines of a changed file. */
export interface Fragment {
  /** `F01`…, in the order of the diff. */
  id: string;
  file: string;
  /** The file is new in the branch. */
  added: boolean;
  /** Lines in the branch's version (`end < start`: only removed lines). */
  start: number;
  end: number;
  /** Lines in base's version. */
  oldStart: number;
  oldEnd: number;
  /** The changed lines with their `+`/`-`; none — a binary, a rename or a mode alone, an empty file. */
  lines: string[];
  /** A piece with no lines: what git says of it (the objects, the names, the modes) — what a reason of such is told by. */
  mark?: string;
}

export type FragmentRole = "main" | "supporting" | "test";

/** A piece as a reason or a part names it. */
export interface Named {
  id: string;
  role: FragmentRole;
  /**
   * Its own lines of the piece (the branch's, ranges inclusive) and those nobody names — a new file is one piece, and several
   * parts may each be a stretch of it. Absent — the piece whole.
   */
  lines?: [number, number][];
}

/**
 * How to bring both versions to where the reason shows and make it show (a page opened, a button pressed, the value typed
 * that a new mask reformats). The steps are the scenarios' own (src/compare/steps.ts): the screen plays them in both versions.
 */
export interface ReasonScenario {
  start: string;
  steps: Step[];
  /** Whose screen the steps end on (`ScreenSaid`), by the diff; absent — Twinfork tells by the two pages. */
  screen?: ScreenSaid;
  /** Only who is not signed in sees it: shown logged out, on the data the versions had before the review's user was made. */
  signedOut?: true;
  /** The element to look at once the steps are done. */
  look?: Anchor;
  /** Words of the line a service writes to its log at the last step: the change is seen there, and on no page. */
  log?: string;
  /** What the writer could not know from the diff (option texts, random content). */
  note?: string;
}

/**
 * A thing the agent settled without the person: a number, a limit, a default, an order, something gone. Known by its words —
 * two of one change never have the same.
 */
export interface Decision {
  what: string;
  /** Where it is in the code; empty — no place was named (of a thing that is gone there may be none). */
  fragments: Named[];
}

/**
 * A part of a new feature told as one reason: a thing the person sees apart — a screen, a button, a rule — with its own
 * code. The feature is accepted whole (as a first version) or part by part.
 */
export interface ReasonPart {
  name: string;
  what: string;
  fragments: Named[];
  /** What the agent settled in it by itself, the most important first; absent — it named nothing. */
  decisions?: Decision[];
  /** Where it is on the reason's own screen, once the reason's steps are done. */
  look?: Anchor;
  /** Its own way, from the first screen, when it shows elsewhere than the reason's screen. */
  scenario?: ReasonScenario;
  /** Set as the telling is read (`toldApart`, reasons/key.ts): as a reason's. */
  apart?: string;
  alike?: true;
}

export interface Reason {
  /** What the person sees, in the app's own words. */
  name: string;
  /** One sentence: what changes for the user. */
  what: string;
  /** How to see it in the running app, from its first screen. */
  where: string;
  /** Every piece of the reason: its own and all its parts'. */
  fragments: Named[];
  /** Absent — nobody told how to reach it yet. */
  scenario?: ReasonScenario;
  /** No scenario brings it to the screen, and why: it is read, not looked at. Never beside a `scenario`, its own or a part's. */
  cannot?: Cannot;
  /** What the agent settled in it by itself, its parts' own aside; absent — it named nothing, which is not «there was nothing». */
  decisions?: Decision[];
  /** A new feature's parts; absent — the reason is one thing. */
  parts?: ReasonPart[];
  /** Set as the telling is read (`toldApart`, reasons/key.ts): what its key takes beside its code, when another reads the same. */
  apart?: string;
  /** Another change may have had its key of before 2026-12-24 too: nothing said by that one is taken over. */
  alike?: true;
}

/**
 * One element as each version has it, by the writer's word: the third of three alike menus, a heading that got other words. What
 * is inside the two is of one thing as well. Of the whole branch, not of a change: a click may be repeated on what no change touched.
 */
export interface ElementPair {
  base: Anchor;
  branch: Anchor;
}

/** Who wrote the reasons. */
export interface ReasonsBy {
  who: "agent" | "model";
  model?: string;
  effort?: string;
  seconds?: number;
  /** Estimated price of the call, USD. */
  usd?: number;
}

export interface ReasonsFile {
  version: 1;
  branch: string;
  base: string;
  head: string;
  by: ReasonsBy;
  fragments: Fragment[];
  reasons: Reason[];
  /** Absent — the writer named no pairs. */
  same?: ElementPair[];
  /** What of the writer's file could not be taken (a scenario that failed validation), in words. */
  errors?: string[];
}
