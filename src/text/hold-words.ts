// What is said in place of «ready to merge» while everything is accepted and the merge is held — one row per hold: the
// head's word (also `twinfork status` and the status line), the card over the list, the merge dialog before the press.
// Plain strings.
import { LEFT, MERGE } from "./pile-words.js";

/** What holds the merge once everything is accepted (portal/app/compare/review/merge-standing.ts). */
export type Held = "paused" | "comparing" | "not-compared" | "untold" | "unread";

const them = (n: number): string => (n === 1 ? "it" : "them");

const NOT_ON_SCREEN = "This round's page has not been compared on screen.";
const MAY_BRING = "This page is not compared yet — it may bring new items.";

/** Of a branch told as changes: how much of its diff no change names. */
export const untoldPieces = (n: number): string =>
  `${n} ${n === 1 ? "piece" : "pieces"} of the code in no change`;

interface HoldWords {
  /** After «9 of 9 accepted · »; `n` — of `untold` the pieces in no change, of `unread` what cannot be shown and is not read. */
  head: (n: number) => string;
  card: { title: string; text: (accepted: number, total: number, n: number) => string };
  /** The merge dialog; `box` — why, over the files if there are any. `paused` says its own reason (unavailable-words.ts). */
  dialog: { title: (n: number) => string; box: (n: number) => string };
}

export const HOLD_WORDS: Record<Held, HoldWords> = {
  paused: {
    head: () => "comparison paused",
    card: {
      title: "Accepted, comparison paused",
      text: (accepted, total) =>
        `${accepted} of ${total} accepted. Neither version answers now — nothing is compared.`,
    },
    dialog: {
      title: () => "Merge while the comparison is paused?",
      box: () => "Neither version answers now — nothing is compared.",
    },
  },
  comparing: {
    head: () => "comparing this page…",
    card: {
      title: "Comparing this page…",
      text: (accepted, total) => `${accepted} of ${total} accepted so far. ${MAY_BRING}`,
    },
    dialog: { title: () => "Merge while this page is being compared?", box: () => MAY_BRING },
  },
  "not-compared": {
    head: () => "not compared yet",
    card: {
      title: "Accepted, not compared yet",
      text: (accepted, total) => `${accepted} of ${total} accepted. ${NOT_ON_SCREEN}`,
    },
    dialog: { title: () => "Merge a round not compared yet?", box: () => NOT_ON_SCREEN },
  },
  untold: {
    head: untoldPieces,
    card: {
      title: "Accepted, not all of the code told",
      text: (accepted, total, n) => `${accepted} of ${total} accepted. ${untoldPieces(n)}.`,
    },
    dialog: {
      title: (n) => `Merge with ${untoldPieces(n)}?`,
      box: (n) => `The agent named no change for ${n === 1 ? "this piece" : "these pieces"}:`,
    },
  },
  unread: {
    head: LEFT.toRead,
    card: {
      title: "Accepted, not all of it read",
      text: (accepted, total, n) =>
        `${accepted} of ${total} accepted. ${n === 1 ? "1 change cannot be shown and is" : `${n} changes cannot be shown and are`} not read.`,
    },
    dialog: {
      title: (n) => MERGE.title({ notRead: n }),
      box: (n) =>
        `${n === 1 ? "This change" : "These changes"} cannot be shown, and nobody read ${them(n)}:`,
    },
  },
};
