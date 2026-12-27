// The result of comparing two snapshots: what the list shows and what the agents draw.
// Pure data, shared by the portal (browser) and the tests (Node).
import type { Side } from "../types.js";
import type { Broken, ItemKind, Mark, Seam, Truncated, Uncompared } from "./protocol.js";

export type { ItemKind };

export type ChangeField =
  | "text"
  | "attr"
  | "class"
  | "visible"
  | "size"
  | "place"
  | "tag"
  | "state";

export interface FieldChange {
  field: ChangeField;
  /**
   * Attribute name for "attr", the state's name for "state" (value, checked, aria-expanded …);
   * "tail" for a "text" change past the first 200 characters: before / after are the piece of the text around the first
   * difference (`fragmentsAround`); none where the versions did not keep the text there (`SnapNode.tailText`).
   */
  name?: string;
  before?: string;
  after?: string;
  /** "tail" only: the hash of the branch's text past the 200th character: an accept stands on all of it, not on the piece. */
  digest?: string;
}

/**
 * One line of what changed inside a reworked element, «was → is»
 * (`rework-words.ts`). `sign`: − left, + came, → one in place of another, ~ an element inside changed, ↔ a size or a place.
 */
export interface ExplainLine {
  sign: "−" | "+" | "→" | "~" | "↔";
  /** The line as this element says it: «button «Me» at the start». */
  text: string;
  /** The same, the words of the elements in both versions said by their kind: what alike elements of a group say once. */
  shape: string;
  /**
   * The nodes the line is about, in each version's snapshot —
   * what came in the branch, what left in base, an element inside in both. None on lines made before (saved items).
   */
  at?: { base: number[]; branch: number[] };
  /**
   * What code writes of the elements the line is about — `names`: classes, ids, test ids, labels, the values that changed;
   * `words`: what they say on the screen; `gone` — of `names`, those base alone has: one
   * edit may have taken them out and another put its own there; `look` — only a size, a place or a look differs, what a style alone can do:
   * the names the element `wears` and the sizes and colours it has `now`. An edit
   * of the branch is told by them (src/branchmap/edit-seen.ts).
   */
  about?: {
    names: string[];
    gone?: string[];
    words: string[];
    look?: { wears: string[]; now: string[] };
  };
  /** A line of several blocks at one place: each block as a line of its own — they may be of several edits. */
  split?: ExplainLine[];
  /**
   * An element in both versions that has other names in the branch may be two elements the snapshots took for one: then it says
   * this — one left, one came. The code tells which (src/branchmap/edit-seen.ts). On the first line of the element; [] on its
   * other lines: of two elements there is no size and no place that changed.
   */
  pair?: ExplainLine[];
  /** Of alike elements folded ×N: in how many of them it is said; absent — in the one. */
  of?: number;
}

export interface DiffItem {
  /** Stable while the page does not change: survives a re-snapshot with the same elements. */
  id: string;
  kind: ItemKind;
  /** Human name: «Button “Create task”», «Field “Due date”», «Heading h1». */
  label: string;
  /** One line under the label: «Add task → Create task», «visible on base», «from “Form” to “Header”». */
  detail: string;
  /** Selector-like key for people: [data-testid=x], input[name=y], h1. */
  key: string;
  /** Page area for grouping the list. */
  area: string;
  /** Node index in the base / branch snapshot; absent on the side where it does not exist. */
  base?: number;
  branch?: number;
  changes: FieldChange[];
  /** Meaningful elements inside an added/removed block. */
  childCount: number;
  /**
   * A size or place item whose element a component of this changed file draws (`own-code.ts`): its lines stand in under
   * «Code» for the element's line a production build does not name. Absent — not known.
   */
  ownFile?: string;
  /** An added/removed block: the node that names it (its field, button, heading), same side. */
  head?: number;
  /** A reworked element: its inner changes. */
  children?: DiffItem[];
  /** A reworked element: its inner changes as lines «was → is»; absent — none could be made. */
  explain?: ExplainLine[];
  /**
   * On an inner change of an element's item, the id a mark on it is said by
   * (`PersonVerdict.part`) — its kind and its element's anchor, as an item's uid is made (one-change.ts `withParts`),
   * stable between rounds and between the pages of one item, unlike `id`. Set by the list; absent — saved before.
   */
  part?: string;
  /**
   * The same change in N similar elements, folded into this one item. `values` — one field changed
   * in N rows each its own way («<field> changed in N rows · values differ»): every row's values, in the order of `base`/`branch`;
   * absent — one and the same before → after in all (×N). `oneEdit` — with `values`: the rows are what stayed after an
   * odd row left them, and all made one edit: one example is enough to show it. Not what an accept stands on.
   */
  repeat?: {
    count: number;
    base: number[];
    branch: number[];
    values?: RowValues[];
    oneEdit?: true;
    /**
     * A fold of reworked elements — what came into the rows past the first (`children` holds the
     * first's) or left them: filled on the page as the first's are.
     */
    fills?: { base: number[]; branch: number[] };
    /**
     * Every element's changes, when they are not all the same (alike cards moved each its own distance: the line says the
     * first's, «40 px right») — what an accept of the fold stands on (`review/signature.ts`). Absent when they are.
     */
    changes?: FieldChange[][];
  };
  /**
   * An «added» item: the block as the branch draws it (`blockContent` — the text and the structure inside, of every
   * block of a fold ×N), what an accept of it stands on.
   * Absent on other kinds, on an added block inside a reworked element, and on an item saved before.
   */
  content?: string;
  /**
   * An added or removed block of several elements: the words on it, each element's its own (`blockWords`). Its name has one
   * element's, and which edit of the branch wrote or took out the rest is read off these. Absent — one element, or saved before.
   */
  says?: string[];
  /**
   * An added or removed block whose icons are no elements of their own any more (`blockSize`): the words it had when they were
   * counted. An accept is signed with them, so one given before holds (`review/signature.ts`). Absent — the words are the same.
   */
  signedAs?: { label: string; detail: string };
}

/** One row of a «values differ» item: the row's name («Figma seats») and its field's values. */
export interface RowValues {
  row: string;
  before: string;
  after: string;
}

export type PageState =
  /** One of the snapshots has not arrived yet. */
  | "loading"
  | "normal"
  /** Missing on base (404 or a not-found page): new functionality, not a diff. */
  | "new-page"
  /** Less than 30% of elements matched: a list would be noise. */
  | "rewritten"
  /** A side is stuck on the login page. */
  | "login-failed"
  /** Both versions answer the same 4xx / 5xx for the page (`PageDiff.errorStatus`): nothing to compare. */
  | "both-error"
  /**
   * A version did not draw the page — blank, or under its dev server's error overlay (`PageDiff.notDrawn`): its
   * elements are not missing, they were never drawn, so no item stands for them.
   */
  | "not-drawn";

export interface AreaGroup {
  area: string;
  items: string[];
}

export interface PageDiff {
  state: PageState;
  /**
   * `both-error`: the code both versions answer (404, 500…). On a page both drew all the same under the same 5xx (the
   * client replaced a dev server's error document) the code too, the page compared. Absent otherwise.
   */
  errorStatus?: number;
  /**
   * `not-drawn`: each version that did not draw the page, and how; on a `loading` diff — a version still loading that
   * has drawn nothing yet. Absent otherwise.
   */
  notDrawn?: Partial<Record<Side, Broken>>;
  /** The mirror of `new-page`: base has the page, the branch does not. What it had is listed as removed all the same. */
  gone?: true;
  /** Matched meaningful elements / meaningful elements of the larger side. */
  matchRate: number;
  items: DiffItem[];
  /** Items in page order, grouped by area. */
  groups: AreaGroup[];
  counts: Record<"changed" | "added" | "removed", number>;
  /** Base node → branch node for every matched element (scroll sync, focus). */
  pairs: Array<[number, number]>;
  /** Snapshot seqs this diff was computed from. */
  seq: { base: number; branch: number };
  /**
   * A version's snapshot was cut at the node limit: the rest of the page is not compared. The
   * fewer elements taken and the larger page of the two.
   */
  truncated?: Truncated;
  /**
   * Some children were too many to align exactly (LCS over the limit): they were paired in page
   * order by their strict signature — moved and changed among them may be imprecise.
   */
  approx?: true;
  /** What either version has that is not compared (the larger count of the two). */
  uncompared?: Uncompared;
  /**
   * Matched elements whose only change is their testid (`testidChange`) —
   * no items; the line «Hidden · test attributes only · N» under the list opens them, as the items they used to be.
   * In page order; absent — none.
   */
  testOnly?: DiffItem[];
}

export interface SideMarks {
  marks: Mark[];
  seams: Seam[];
}
