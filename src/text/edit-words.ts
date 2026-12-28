// What the list says of an edit of the branch besides its name (edit-name-words.ts): whether it was seen, that it runs
// nowhere, what is left out of the list. No imports: the tutorial (plain Node) reads this file as it is.
const counted = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** The pages it was looked for on, named up to this many. */
const PAGES = 3;
const named = (pages: readonly string[]): string => {
  const more = pages.length - PAGES;
  return `${pages.slice(0, PAGES).join(", ")}${more > 0 ? ` and ${more} more` : ""}`;
};

/** What the comparison reads nothing of (`Blind`, uncompared-words.ts), as a line about a page names it. */
const HAS = {
  canvases: "a canvas",
  frames: "an iframe",
  closed: "a closed web component",
  svgText: "an svg with text",
};
type Has = keyof typeof HAS;

const cannotRead = (pages: readonly string[], has: readonly Has[]): string => {
  const what = has.map((k) => HAS[k]).join(" and ");
  const inIt = has.length > 1 ? "in them" : has[0] === "canvases" ? "drawn in it" : "in it";
  return `${named(pages)} ${pages.length === 1 ? "has" : "have"} ${what}: Twinfork cannot read what is ${inIt}`;
};

/** How the line of a change looked for and not found begins; its pages follow. */
export const NOT_THERE = "Not shown — opened";

export const EDIT_WORDS = {
  /** The list's two parts: the changes the page on screen shows now, then the rest. */
  here: "On this page",
  /** The change the page was opened for, when the page does not show it. */
  now: "Now",
  next: "Next",
  /** Under a card: whether a difference of it was on screen. */
  shownHere: "Shown here",
  shown: "Shown",
  /** Beside it, of a change on a screen, or a part of one, only the branch has: nothing in base to compare. */
  newInBranch: "new in the branch",
  /** Beside it, of a change told by its code alone: it ran at the button that led here. */
  ranHere: "its code ran on a click",
  ranForAgent:
    "Its code ran on a click in the branch, and the page differs from base after it: looked at on screen.",
  newInBranchForAgent:
    "It was on screen in the branch, where base has nothing to compare it with: nobody can tell a difference, only look.",
  maybeShown: "May be among what this page shows",
  notShown: "Not shown yet",
  /** A hint of a hover, gone with the pointer: for the agent, who sees no dot on a card. */
  shownBefore: "It was on screen before, and is not now",
  /** Its pages were open in both versions and nothing of it was on them: where it was looked for. */
  notThere: (pages: readonly string[]): string => `${NOT_THERE} ${named(pages)}: not there`,
  /** The app's buttons were pressed out of sight, and none led to it. */
  notBehind: (tried: number): string =>
    `Not found by clicks — ${counted(tried, "button", "buttons")} tried`,
  /**
   * Its pages were open, and the comparison does not read all of them: a line for each kind of what it reads nothing of — a
   * canvas, a frame —, and one for the pages where it is something else (a value it masks, a page too large).
   */
  unread: (
    edit: {
      unread?: readonly string[];
      blind?: ReadonlyArray<{ page: string; has: readonly Has[] }>;
    },
    name: (pages: readonly string[]) => string[],
  ): string[] => {
    const alike = new Map<string, { has: readonly Has[]; pages: string[] }>();
    for (const { page, has } of edit.blind ?? []) {
      const key = has.join();
      alike.set(key, { has, pages: [...(alike.get(key)?.pages ?? []), page] });
    }
    const said = new Set(edit.blind?.map((b) => b.page));
    const rest = (edit.unread ?? []).filter((p) => !said.has(p));
    return [
      ...[...alike.values()].map((a) => cannotRead(name(a.pages), a.has)),
      ...(rest.length ? [`Twinfork cannot compare all of ${named(name(rest))}`] : []),
    ];
  },
  /** The same, after «nothing differs» of an edit whose code ran there. */
  openedOn: (pages: readonly string[]): string => `Opened: ${named(pages)}.`,
  /** The accept waits while its page is on the way: it may show in a moment. */
  onTheWay: "Its page is being opened and compared — it may show in a moment",
  /** A difference that comes from this change or from another, which is not known. */
  maybe: (n: number): string => `${counted(n, "difference", "differences")} may come from this`,
  maybeHere: "May come from this",
  /** The button of a change not on screen. */
  open: (page: string): string => `Open ${page}`,
  /** The button of a change seen in a state of this page the person has left, when no step leads back to it. */
  again: "Show it again",
  /** The button of a change some steps on its page lead to: Twinfork takes them in both versions. */
  go: (steps: number): string => `▶ Go there · ${counted(steps, "step", "steps")}`,
  /** The same by the way the agent left for this page. */
  goAgent: (steps: number): string =>
    `▶ Go there · agent's way, ${counted(steps, "step", "steps")}`,
  /** The same when the last button of the way is the person's to press. */
  press: (name: string): string => `▶ Press “${name}”`,
  needsAction: "It shows on this page after an action: a menu, a dialog, a pointer over it.",
  /** The same of a change above every page — a style, the shell: which page it shows on is not known. */
  needsSearch: "It may show on another page, or after an action.",
  /** The person shows the way to a change Twinfork has none to; the key stands beside. */
  record: "Show the way — record",
  morePlaces: (n: number): string => `${counted(n, "more place", "more places")}`,
  code: "Code",
  /** The tag and the line of code that runs but changes nothing. */
  nothing: "Changes nothing",
  nothingWhy: "No page uses it, as far as the code says",
  nothingForAgent:
    "Nothing in the app uses these lines, as far as the code says: apply them or remove them.",
  /** The agent's check written for the change, when both versions end the same. */
  same: "Code changed, the same on screen",
  /** The same, with no check: its components drew the pages opened. */
  drawnSame: "The pages opened so far ran this code in both versions: nothing differs on them.",
  check: (name: string): string =>
    `The agent's check “${name}” was played in both versions: nothing differs at its end.`,
  checkForAgent: (file: string): string =>
    `The scenario ${file} written for it was played in both versions: both end the same.`,
  /** What is left out of the list: it cannot change what the app does. */
  basket: "No visible trace",
  basketWhy: (files: number, lines: number): string =>
    `${counted(files, "file", "files")}, ${counted(lines, "line", "lines")} — can't change what the app does`,
  /** Outside the folded basket: a test is not taken away in silence. */
  testGone: (n: number): string => `${counted(n, "test file", "test files")} removed`,
  testRed: (file: string): string => `Base's test ${file} fails on the branch's code`,
  /** The branch repaired it: told, and nothing to decide. */
  testFixed: (file: string): string => `Test ${file} was red before the branch, it passes now`,
  /** A difference no change of the branch explains. */
  loose: "Not from a known change",
  looseWhy: "Twinfork cannot say which change this is from",
  /** A difference found a moment ago. */
  waiting: "Finding which change this is from…",
} as const;
