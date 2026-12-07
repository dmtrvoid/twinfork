// The words of the «Round N» tab — what a round brought (src/round/slice.ts).

import { plural } from "./labels.js";

/** The kinds of the round (src/round/slice.ts `RoundKind`), spelled here: `text/` is a leaf. */
type Kind = "changed" | "code" | "page" | "new" | "gone";
/** What the round's code touched of an item (src/round/touched.ts `Touch`), as the words read it. */
type Touched =
  | { how: "precise"; by: "component" | "lines" | "text"; file: string; scope?: string }
  | { how: "page"; file: string };

const short = (sha: string) => sha.slice(0, 7);
const base = (path: string) => path.split("/").pop() ?? path;

export const ROUND_WORDS = {
  /** The chip of the open panel. */
  tab: (n: number) => `Round ${n}`,
  /** The icon of the folded rail: its word is the round. */
  rail: (n: number) => `R${n}`,
  /** The head's second line: «since a1b2c3 · 3 commits». */
  since: (sha: string, commits: number) =>
    `since ${short(sha)} · ${commits} ${plural(commits, "commit", "commits")}`,
  /** A tag of the item's kind, in the head's count, at its row and at its number on the page. */
  tag: {
    changed: "changed",
    code: "code",
    page: "page",
    new: "new",
    gone: "gone",
  } satisfies Record<Kind, string>,
  /** On the page, at the item's number. */
  pageTag: {
    changed: "changed",
    code: "code · same on screen",
    page: "page code",
    new: "new",
    gone: "gone",
  } satisfies Record<Kind, string>,
  section: {
    changed: "Changed on screen",
    code: "Code touched · same on screen",
    page: "Page code changed",
    new: "New",
    gone: "Gone",
  } satisfies Record<Kind, string>,
  /** Under the folded «Page code changed»: why these are not undone in bulk. */
  pageNote: "only a file of the page · not in Undo",
  /** A file most items are credited to changed: told once, it marks nobody. */
  shared: (files: string[]) => `shared: ${files.map(base).join(", ")} changed`,
  undo: (n: number) => `↶ Undo ${n}`,
  undoNote: "accept this round touched",
  undoName: (n: number) => `Undo ${n} ${plural(n, "accept", "accepts")} this round touched`,
  /** What the round's code touched of the item, under its row. */
  touch: (t: Touched): string => {
    if (t.how === "page") return `a file of its page · ${base(t.file)}`;
    if (t.by === "component") return `in ${t.scope ?? base(t.file)} · ${base(t.file)}`;
    if (t.by === "lines") return `its code${t.scope ? ` in ${t.scope}` : ""} · ${base(t.file)}`;
    return `its text · ${base(t.file)}`;
  },
  /** Under a changed row: its accept came off by itself. */
  acceptedIn: (round: number) => `was accepted in round ${round}`,
  nothing: "The round brought nothing to this review",
};
