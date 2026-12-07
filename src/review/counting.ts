// What counts on a screen of the review — one table. The head's
// «N of M accepted», the chips «Left / Comments / All», the foot's «N items left», the merge and `feedback.md`
// all ask this file whether a record of the review is an item to accept; none of them keeps a condition of its own.
// Which of them a round checks by opening their page («to recheck») is here too.
// A leaf: types and the leaf review/judges.ts only, so the list (src/compare/list.ts) can use it to tell a line of state from an item.
import { judgedFile } from "./judges.js";
import type { FileSubject, ReviewItem, Subject } from "./types.js";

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
  // An agent's scenario that gave no change holds the merge like an item nobody looked at.
  "no-change": "item",
};

/**
 * Which places of the branch map leave a file for the person to decide on. A seen file and a backend
 * file are judged through the items that point to them. A file not seen yet and one nothing points to
 * (a server file no answer shows, a config, a README) are not: they wait for a verdict of their own.
 * Code changes with no visible effect: a file loaded on a compared page
 * where nothing differs is checked — it waits for nothing and shows in the panel's quiet block; only a
 * component loaded there but not drawn (`drawn: false`) was never on screen, and waits. Neither does a module of functions or data (`module`, money.ts) — it draws nothing, so a page
 * where it gives no difference proves nothing of it; it waits until a page shows its change (it is «seen» then,
 * judged through those items) or the person accepts it by hand. Nor does a component drawn only in passing states (`passing`, a hover) — what it draws is on
 * no screen a route reaches; it waits until the person accepts it. «Nothing differs» proves little more of a file loaded there, so it waits by what
 * its lines touch (`touches`, branchmap/edit-touches.ts) — all but comments, whitespace, the order of imports and types,
 * which hold nothing wherever they are. A `Record`, so
 * a new place has to say whether it waits. The one rule behind the count of the items left, the section
 * of files in `feedback.md`, the summary, the branch tab's badge, the return sheet and «Send back to agent».
 */
const FILE_WAITS: Record<
  FileSubject["group"],
  boolean | "by-its-edit" | "by-its-place" | "by-its-lines"
> = {
  unseen: true,
  "behind-action": "by-its-edit",
  unlinked: true,
  // A file seen by its route with no item of its
  // own (a server's page open in both) waits when its edit stands where the page's opening may not have run it (`place.asks`).
  // One its items showed waits while changed lines of it no
  // item shows (`unshown`, branchmap/unshown.ts).
  seen: "by-its-place",
  // A server file is judged through its API items, but its lines
  // that took a field out of an answer the web code still reads wait as the lines no item shows (branchmap/still-read.ts).
  backend: "by-its-lines",
};

/** A file's place: the review's `FileSubject` or the branch map's `FileGroup`, both say it alike. */
type FilePlace = Pick<
  FileSubject,
  "group" | "drawn" | "module" | "passing" | "touches" | "inPart" | "place" | "unshown"
>;

/**
 * Why a file waits, in the words of the screen; null — it does not. `in-part`: it is on a page the comparison did not see all of, whatever was found on what it did
 * see; the map says so only of a file whose lines touch something. `cannot-see`: the comparison does not read such an
 * edit, the person looks and accepts. `after-action`: the edit is in a state not opened, a component not drawn, a module
 * that draws nothing; opening that state compares it. The rest, `not-checked`, are the file's place on the map: no
 * compared page loaded it, it is linked to nothing, it is drawn only in passing (a card of its own).
 * `refactoring` — a component's code changed and the pages that load it
 * draw the same: one section, one button (review/refactoring.ts: on the screen
 * «Code changed», not «Refactoring», and nothing accepts it by itself). Only `code`: a date, a style or words the comparison
 * cannot tell stay `cannot-see`. `may-not-run` — a file seen by its route whose edit stands
 * where the page's opening may not have run it (`place.asks`): one «✓ Looked, accept». `unshown` — a file its items showed with changed lines none of them shows (`unshown`): «CODE · N lines no item shows», one
 * «✓ Looked, accept» for the file, never in a batch (review/say.ts).
 */
export type FileWait =
  | "in-part"
  | "cannot-see"
  | "after-action"
  | "not-checked"
  | "refactoring"
  | "may-not-run"
  | "unshown";

export function fileWait(at: FilePlace): FileWait | null {
  if (at.inPart?.length) return "in-part";
  const waits = FILE_WAITS[at.group];
  // The map gives a seen file a place only when no item of its own showed it (branchmap/link.ts
  // `placed`); its edit under a condition, in a handler, after an early return in a server's route (`askPlace`) asks for one
  // «✓ Looked, accept» until an item shows it. No trace of what ran is read: the place in the code is all.
  // One its items showed waits while some changed line of it no item shows (branchmap/unshown.ts).
  if (waits === "by-its-place") {
    if (at.place?.asks) return "may-not-run";
    return at.unshown?.length ? "unshown" : null;
  }
  if (waits === "by-its-lines") return at.unshown?.length ? "unshown" : null;
  if (waits !== "by-its-edit") return waits ? "not-checked" : null;
  if (at.touches === "nothing") return null;
  if (at.passing === true) return "not-checked";
  if (at.drawn === false || at.module === true || at.touches === "text") return "after-action";
  if (at.touches === "code") return "refactoring";
  // Absent: a file the map placed before it read the lines, as it was then: checked.
  return at.touches ? "cannot-see" : null;
}

export const fileWaits = (at: FilePlace): boolean => fileWait(at) !== null;

/**
 * Why a file waits, with the Root causes of the round in mind (`rootsOf`): the file of one is judged through that item, but
 * what the root says is of what was compared, so `in-part` stays. The one rule of the count and the
 * panel, the portal asks this and keeps no condition of its own.
 */
export function fileWaitOf(
  at: FilePlace,
  path: string,
  rootFiles?: ReadonlySet<string>,
  same = true,
): FileWait | null {
  const wait = fileWait(at);
  if (wait !== "in-part" && rootFiles?.has(path)) return null;
  // «the same on every page compared» holds only while nothing on the screen differs (`rootsOf`'s
  // `same`); beside a difference (long-title: a row an action drew) a component's code is what the comparison cannot see.
  return wait === "refactoring" && !same ? "cannot-see" : wait;
}

/** Counted by why it waits: those accepted are not in it. */
export type FileWaits = Record<FileWait, number>;

export const noFileWaits = (): FileWaits => ({
  "in-part": 0,
  "cannot-see": 0,
  "after-action": 0,
  "not-checked": 0,
  refactoring: 0,
  "may-not-run": 0,
  unshown: 0,
});

/**
 * The files the head calls «code changes to look at» — the
 * section «Code changed» (`refactoring`) and the files seen by their route whose edit may not have run (`may-not-run`).
 * And the files with lines no item shows (`unshown`) — the refusal of a merge names them so until the
 * screen says «N lines to look at».
 */
export const codeChangesOf = (w: FileWaits): number => w.refactoring + w["may-not-run"] + w.unshown;

/**
 * Of those, the files the words call «not checked» (`QUIET.notChecked`): what opening a state or a page would check. The head
 * and the refusal of a merge say the same number.
 */
export const notCheckedOf = (w: FileWaits): number => w["after-action"] + w["not-checked"];

/** The pages compared in part a file waits on; none — it waits for another reason, or not at all. */
export const partPagesOf = (at: FilePlace): string[] => at.inPart ?? [];

/**
 * Which kinds a round sees by having their page on screen: an element, a page that is
 * new or rewritten, a data root — the list sends them to the keeper when they are live in a round that has not seen
 * them yet — and a task, whose link is made anew each round. Such an item accepted in an earlier round and not seen
 * in this one is «to recheck». A file, an API or database finding and the schema are not checked by opening a page;
 * a line of state is no item. A `Record`, so a new kind has to say.
 */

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
  "no-change": "scenario",
};

const SEEN_FAMILIES: readonly SubjectFamily[] = ["element", "page", "data", "task"];

export const seenOnPage = (kind: Subject["kind"]): boolean => SEEN_FAMILIES.includes(FAMILY[kind]);

/** Of an in-memory state the person left (`Entry.left`, src/compare/list.ts `markLeft`). */
export const isLeft = (s: Subject): boolean => "left" in s && s.left === true;

/**
 * Under «Earlier states», nobody has said a word on it. It
 * is an item like any other and holds the merge, the way out is «Accept» or «Drop»; the words say why the merge is held.
 */
export const leftWithoutVerdict = (item: ReviewItem): boolean =>
  isLeft(item.subject) && !item.thread.length;

/** A record that is only said on the screen, not an item (a line of state). */
export const isLineKind = (kind: Subject["kind"]): boolean => COUNTING[kind] === "line";

/**
 * Whether a record of the review is an item to accept. `roots` — the ids of the data roots of the review: an
 * element under one is accepted with the root while the root is there; without `roots` it never counts
 * alone. `rootFiles` — the files the roots seen this round have their Root cause in (`rootsOf`): such a file is
 * judged through its root (the branch map says so too — branchmap/link.ts puts the
 * root's file under «seen» — but only once it is computed again, a beat after the root came: «0 of 2» for a moment),
 * unless it is on a page compared in part (`fileWaitOf`).
 * A file that left the diff (`gone`) keeps its conversation but is no more a thing to accept.
 */
export function countsItem(
  item: ReviewItem,
  roots?: ReadonlySet<string>,
  rootFiles?: ReadonlySet<string>,
): boolean {
  const s = item.subject;
  const how = COUNTING[s.kind];
  if (how === "line") return false;
  if ("under" in s && s.under && (!roots || roots.has(s.under))) return false;
  if (s.kind !== "file") return how === "item";
  return item.gone === undefined && fileWaitOf(s, s.path, rootFiles) !== null;
}

/** A list entry the review has no record of yet (no thread, no roots) — does the count hold it? The chips before a review. */
export const countsEntry = (e: Subject & { uid: string }): boolean =>
  countsItem({ id: e.uid, subject: e, files: [], seenIn: 0, thread: [] });

/**
 * The data roots of the review for `countsItem`: their ids, and the files judged through an item — those of the roots seen
 * in `round` and not gone (a root last seen in an earlier round says nothing of its file now — it may have changed again
 * since), and the client files that adapted to a new shape of an answer whose `api-shape` item is
 * in the review and not gone (`FileSubject.adapts`): the two halves of one edit, accepted as one.
 */
export function rootsOf(
  items: readonly ReviewItem[],
  round: number,
): { ids: Set<string>; files: Set<string>; same: boolean } {
  const ids = new Set<string>();
  const files = new Set<string>();
  const shapes = new Set<string>();
  // Nothing on the screen differs — no element, page or data item still there (`fileWaitOf`).
  let same = true;
  for (const i of items) {
    if (i.gone === undefined && SCREEN_FAMILIES.includes(FAMILY[i.subject.kind])) same = false;
    if (i.subject.kind === "api-shape" && i.gone === undefined) shapes.add(i.id);
    if (i.subject.kind !== "data") continue;
    ids.add(i.id);
    // A record not as the list makes it (a hand-written review, a test's stand-in) may have no root: no file then.
    // A root whose verdict only guesses its place (`unknown`, `noise`) judges no file.
    const file = i.subject.root ? judgedFile(i.subject.root) : null;
    if (file && i.gone === undefined && i.seenIn >= round) files.add(file);
  }
  for (const i of items) {
    if (i.subject.kind === "file" && i.subject.adapts?.some((u) => shapes.has(u))) {
      files.add(i.subject.path);
    }
  }
  return { ids, files, same };
}

/** The families whose items are a difference on the screen. */
const SCREEN_FAMILIES: readonly SubjectFamily[] = ["element", "page", "data"];
