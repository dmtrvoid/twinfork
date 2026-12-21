// The kinds of what a review holds: how each counts and what family it is of. A leaf: the list of the screen reads it too.
import type { Subject } from "./types.js";

/**
 * How each kind of record stands with the count: an `item` is to be accepted (and held by the merge), a `line`
 * is only said («not mirrored», «not compared»: seen, nothing to accept — no number, no J / K, no «Accept»; what holds
 * on a page compared in part is the file of the branch on it, `fileWait`), a `file` counts by the place of the branch map
 * it is in (`FILE_WAITS`). A `Record` keyed by the kinds of
 * `Subject`: a new kind that has no answer is a compile error here, not a condition in a screen.
 */
export const COUNTING: Record<Subject["kind"], "item" | "line" | "file"> = {
  changed: "item",
  added: "item",
  removed: "item",
  moved: "item",
  resized: "item",
  shifted: "item",
  reworked: "item",
  diverged: "item",
  unrepeated: "line",
  uncompared: "line",
  "api-shape": "item",
  "api-status": "item",
  "api-headers": "item",
  slower: "item",
  queries: "item",
  writes: "item",
  schema: "item",
  // A test of base that fails on the branch's code holds the merge like any item.
  test: "item",
  "new-page": "item",
  rewritten: "item",
  data: "item",
  file: "file",
  task: "item",
  // An edit of the branch: the item of the list since it is made of the diff.
  edit: "item",
  // An agent's scenario that gave no change holds the merge like an item nobody looked at.
  "no-change": "item",
};

/** What kind of thing a record is of. */
export type SubjectFamily =
  | "element"
  | "file"
  | "backend"
  | "schema"
  | "tests"
  | "page"
  | "data"
  | "note"
  | "task"
  | "edit"
  | "scenario";

/**
 * Every kind of subject (an entry, a file, a task) in its family. A `Record` keyed by the kinds of
 * `Subject`: a new kind that has no family is a compile error here, not a string compared in a screen.
 */
export const FAMILY: Record<Subject["kind"], SubjectFamily> = {
  changed: "element",
  added: "element",
  removed: "element",
  moved: "element",
  resized: "element",
  shifted: "element",
  reworked: "element",
  diverged: "note",
  unrepeated: "note",
  uncompared: "note",
  "api-shape": "backend",
  "api-status": "backend",
  "api-headers": "backend",
  slower: "backend",
  queries: "backend",
  writes: "backend",
  schema: "schema",
  test: "tests",
  "new-page": "page",
  rewritten: "page",
  data: "data",
  file: "file",
  task: "task",
  edit: "edit",
  "no-change": "scenario",
};

/** A record that is only said on the screen, not an item (a line of state). */
export const isLineKind = (kind: Subject["kind"]): boolean => COUNTING[kind] === "line";
