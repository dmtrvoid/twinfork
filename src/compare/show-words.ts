// The words of a change being shown (ShowGlass.tsx): the line while it opens by itself, the quiet line of a step in the
// slow show.
import { clip } from "../text/labels.js";
import { SHOW_NAME_MAX } from "../text/rules.js";
import type { Anchor } from "./anchor.js";
import { commandName, keysText, keyWords, type Step } from "./steps.js";

const cut = (s: string) => clip(s, SHOW_NAME_MAX);

/** What a target is called: its own words, else the page's for it, else what names it in the code. */
const called = (a: Anchor, page: string | null): string =>
  `«${cut(a.text || page || a.testid || a.name || a.id || a.role || a.tag || "?")}»`;

const PRESSING: Record<number, string> = {
  1: "pressing",
  2: "double-clicking",
  3: "triple-clicking",
};

/** A step as what is being done; `page` — the words its element has on the page. */
function stepDoing(s: Step, page: string | null): string {
  switch (s.type) {
    case "click":
      return `${PRESSING[s.count ?? 1] ?? "pressing"} ${called(s.target, page)}`;
    case "hover":
      return `pointing at ${called(s.target, page)}`;
    case "input":
      return s.secret
        ? `typing the password in ${called(s.target, null)}`
        : `putting «${cut(s.value)}» in ${called(s.target, null)}`;
    case "keys":
      return `typing «${cut(keysText(s.keys))}» in ${called(s.target, null)}`;
    case "key":
      return `pressing ${keyWords(s)}`;
    case "drag":
      return `dragging ${called(s.target, page)} to ${called(s.to, null)}`;
    case "command":
      return `running «${cut(commandName(s.run))}»`;
    default:
      return "taking a step";
  }
}

/**
 * The line under a step of the slow show. It names who acts: «Press …» was read as an order to press it oneself.
 */
export const showLine = (s: Step, page: string | null, at: number, of: number): string =>
  `Twinfork is ${stepDoing(s, page)} · ${at} of ${of}`;

export const SHOW_WORDS = {
  /** The change opened by itself: its steps are playing. */
  opening: "Opening this change…",
  /** Before that: the shows before it used the data up, and both databases go back; `again` — it was shown already. */
  puttingBack: (again: boolean) => `Putting the data back to show it${again ? " again" : ""}…`,
  /** The button that shows it slowly, and what ends the slow part. */
  slow: "Show the way",
  /** The same button where no step is shown on the way: the page opens at the change, and its place is lit anew. */
  again: "Show again",
  skip: "Skip",
  branchOnly: "only the branch has it",
} as const;
