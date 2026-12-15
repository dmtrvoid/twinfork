// What is said in place of «ready to merge» while everything is accepted and the merge is held — one row per hold: the
// head's word (also `twinfork status` and the status line), the card over the list, the merge dialog before the press.
// A leaf: plain strings, no imports.

/** What holds the merge once everything is accepted (portal/app/compare/review/merge-standing.ts). */
export type Held = "paused" | "comparing" | "not-compared" | "unviewed";

const files = (n: number): string => `${n} ${n === 1 ? "file" : "files"}`;

const NOT_ON_SCREEN = "This round's page has not been compared on screen.";
const MAY_BRING = "This page is not compared yet — it may bring new items.";

/** Over the paths of the files accepted without viewing: the card's block, the dialog's, the command line's refusal. */
export const unviewedList = (n: number): string => `${n} accepted without viewing:`;

interface HoldWords {
  /** After «9 of 9 accepted · »; `n` — the files accepted without viewing. */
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
  unviewed: {
    head: (n) => `${n} not checked`,
    card: {
      title: "Accepted, not all checked",
      text: (accepted, total, n) =>
        `${accepted} of ${total} accepted. ${n} of them ${n === 1 ? "was" : "were"} not compared and not looked at.`,
    },
    dialog: { title: (n) => `Merge with ${files(n)} nobody looked at?`, box: unviewedList },
  },
};
