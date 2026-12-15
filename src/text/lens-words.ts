// The words of the lens: the band under the element, its views and zoom,
// its rows, the marks on them and «K of N accepted». A leaf.
import { counted } from "./labels.js";

export const LENS_WORDS = {
  /** The item's button that opens the lens («Lens Z»). */
  button: "Lens",
  /** The close button's name; the band shows «×» and the quiet «esc». */
  close: "Close lens",
  esc: "esc",
  /** The views: the band on a wide window, the bottom sheet on a narrow one (z10). */
  views: "Lens view",
  side: "Side by side",
  swipe: "Swipe",
  stacked: "Stacked",
  zoom: "Lens zoom",
  /** The zoom that fits the element to its crop; the others are the site's pixels × 2 / 4 / 8. */
  fit: "Fit",
  /** The band's top edge: drag, ↑ ↓ or a double click (back to its own height). */
  resize: "Resize the lens: drag, ↑ ↓; double click — reset",
  /** The thumb of a crop whose element is taller than it. */
  scrolled: "Scroll the crop",
  /** The curtain's handle of the swipe; ← → move it. */
  curtain: "Curtain: ← → move it",
  /**
   * The switch of the element's states: «Now» — as it is; the item's own state; «All states» — every
   * kind, the element's own rules marked as the versions differ in them or not.
   */
  states: {
    label: "Element state",
    now: "Now",
    all: "All states",
    differs: "differs",
    same: "same in both",
    none: "no rule here",
    /** Under the switch's list: what can be chosen. */
    hint: "The states this element has rules for in either version can be shown; the page itself stays as it is.",
    /**
     * Beside the switch and on each crop while a state is shown: the crops are that state, not the page as it is now
     * (the level-2 rerun, 2026-12-15: «the lens does not say the crop is a state put on, not the present one»).
     */
    shown: (words: string) => `shown ${words} — not as the page has it now`,
    crop: (side: string, words: string) => `${side} · ${words}`,
  },
  /** A crop of a version that has no rect of the element. */
  absent: "element not in this version",
  /**
   * The crop of the version an added element is not in (base) or a removed one is gone from (the branch): empty, saying so.
   */
  notIn: { base: "element not in base", branch: "element not in branch" },
  /**
   * Over the place an element has in the other version, all of it dimmed: what stands there is not the element (a
   * neighbour that moved up was read as the element's pair, 2026-12-11).
   */
  placeOf: {
    base: "not in base · dimmed: what base has here",
    branch: "not in branch · dimmed: what stands here now",
  },
  /**
   * The crop of a version whose page has the element but draws no box for it (`display: none` at this width, a container
   * query): empty, saying so — the change is real, the screen shows none of it here.
   */
  notShown: { base: "element not shown in base", branch: "element not shown in branch" },
  /** The empty side of a row: the change has nothing there. */
  none: "—",
  /** The hint at the right of the list's head («J / K · A · C»). */
  keys: "J / K · A · C",
  /** The same hint while the lens opens by itself: J / K stay on the items, Shift+↓ / ↑ walk the rows. */
  keysAuto: "⇧↓ / ⇧↑ · A · C",
  /** The list's name for a screen reader. */
  list: "Changes inside",
  /** A row's own menu — the element is decided whole, a change alone only from here. */
  rowMore: (change: string) => `More for the change “${change}”`,
  acceptOnly: "✓ Accept only this change",
  undoOnly: "Undo accept of this change",
  commentOn: "✎ Comment on this change",
  askOn: "? Question on this change",
  /** A change accepted on its own — the row's quiet sign. */
  acceptedAlone: "accepted on its own",
  /**
   * A comment on a row is the item's — the row's words go first in it,
   * so the agent knows which change inside it is about.
   */
  about: (change: string, text: string) => `About “${change}”: ${text}`,
} as const;

/** `LENS_WORDS.about` read back: the change a comment from a lens row is about, and the person's own words; none — not one. */
export function splitAbout(text: string): { change: string; text: string } | null {
  const m = /^About “(.+?)”: ([\s\S]*)$/.exec(text);
  return m?.[1] !== undefined && m[2] !== undefined ? { change: m[1], text: m[2] } : null;
}

/**
 * «6 changes inside», and, with the marks on them: «6 changes inside · 2 of 6 accepted» — the
 * band's head and the item's line in the panel.
 */
export const changesInside = (n: number, accepted?: number): string =>
  `${counted(n, "change", "changes")} inside${accepted === undefined ? "" : ` · ${partsAccepted(accepted, n)}`}`;

/** «2 of 6 accepted»: the changes inside accepted one by one, after «6 changes inside» where it is said. */
export const partsAccepted = (k: number, n: number): string => `${k} of ${n} accepted`;

/**
 * The words of a group's
 * lens — its head by its shape (A a block of all, B the first large and a strip, C frames of a layout pattern), the
 * pattern's rows, the strip's captions and the frames' legend.
 */
export const GROUP_LENS_WORDS = {
  /** The group card's button (and Z on a chosen group): the lens of the group. */
  button: "Lens",
  /** «group · 7 elements · exemplar Mon» — the head on the exemplar. */
  exemplar: (members: number, name: string) =>
    `group · ${counted(members, "element", "elements")} · exemplar ${name}`,
  /** «member 6 of 7 · differs from the exemplar» — the head inside a member, after the crumbs. */
  inside: (k: number, of: number, differs: boolean) =>
    `member ${k} of ${of}${differs ? " · differs from the exemplar" : " · like the exemplar"}`,
  /** The crumbs' way back to the group (Esc does the same). */
  back: (title: string) => `← ${title}`,
  backHint: "Esc — back to the group",
  /** C's head. */
  frames: "group · layout pattern · frames only, no content",
  /** Over the pattern's rows: the numbers stand on the exemplar; a row lights its members in the strip. */
  pattern: "Pattern · the numbers are on the exemplar · a row lights its members",
  /** C's large row: base, the branch. */
  oneRow: "base · one row of the pattern",
  sameRow: "branch · the same row",
  /** C's columns of all members. */
  all: (side: "base" | "branch", n: number) => `${side} · all ${n}`,
  /** The frames' legend (C, B's strip). */
  legend: {
    moved: "moved / resized",
    added: "came",
    removed: "went",
    changed: "other look",
  },
  /** The strip: the exemplar, a member that says what it says, and one that says otherwise («≠ “raise 2.2” stayed»). */
  isExemplar: "the exemplar",
  likeExemplar: "= like the exemplar",
  /** …a line the member says and the exemplar does not; a line of the exemplar it does not say. */
  differs: (line: string) => `≠ ${line}`,
  lacks: (line: string) => `≠ no ${line}`,
  /** The strip's name for a screen reader; a member's tile in it; over it — a click goes into the member. */
  stripHint: "Members · a click or J / K — into one",
  strip: "Members of the group",
  member: (k: number, name: string) => `${k} · ${name}`,
  /** ‹ › of the strip: the member before and after. */
  prev: "Previous member",
  next: "Next member",
} as const;
