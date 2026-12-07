// Which branch files «Off the page» draws and in what order — one reading for
// the panel (OffPage.tsx) and for J / K of an open file (keys.ts: the next file is the next of this list, not a guess). Pure.

import { byEdit } from "../../../../branchmap/edit-shape.js";
import type { MapFile } from "../../../../branchmap/types.js";
import { fileWaitOf } from "../../../../review/counting.js";
import { refactoringOf } from "../../../../review/refactoring.js";
import type { CompareState } from "../model";
import { isNotChecked, isQuietFile, type ReviewView, rootsOfView, viewOf } from "../review/state";

export interface OffPageGroups {
  /** A file its items showed, with changed lines none of them shows — the card of «Decide». */
  unshown: MapFile[];
  /** Loaded on a compared page, not compared in full: «in part», «cannot see», «after an action» — each its block. */
  inPart: MapFile[];
  cannotSee: MapFile[];
  afterAction: MapFile[];
  /** Not seen and not drawn; and those linked to nothing. */
  unseen: MapFile[];
  unlinked: MapFile[];
  /** Server and schema files an item points to: their rows lead to those items, not to the strip. */
  backend: MapFile[];
  /** Of those, the migrations that change existing rows: no item shows how, so each is a card, not «covered». */
  rows: MapFile[];
}

/**
 * The files of the branch map by the block of «Off the page» each is drawn in. `refactoring` — the section's API item ids: a
 * server file of an answer's shape the section «Refactoring» holds is said there, not twice.
 */
export function offPageGroups(
  files: readonly MapFile[],
  view: ReviewView | null,
  refactoring: ReadonlySet<string>,
): OffPageGroups {
  // «One cause — one item»: the file of a Root cause of this round is that item's, not a card of its own (`fileWaitOf`:
  // but for a page compared in part).
  const r = rootsOfView(view);
  const waitOf = (f: MapFile) => fileWaitOf(f.at, f.path, r.files, r.same);
  const judged = (f: MapFile) => r.files.has(f.path) && waitOf(f) === null;
  // A server file with lines a client still reads is the card of «Decide» (`unshown`), not «covered».
  const byItem = (f: MapFile) =>
    f.at.group === "backend" &&
    waitOf(f) !== "unshown" &&
    !(f.backend.length && f.backend.every((u) => refactoring.has(u)));
  return {
    unshown: files.filter((f) => waitOf(f) === "unshown"),
    unseen: files.filter((f) => isNotChecked(f) && !judged(f)),
    inPart: files.filter((f) => waitOf(f) === "in-part"),
    cannotSee: files.filter((f) => waitOf(f) === "cannot-see"),
    afterAction: files.filter((f) => waitOf(f) === "after-action"),
    backend: files.filter((f) => byItem(f) && !f.rowChanges),
    rows: files.filter((f) => byItem(f) && f.rowChanges),
    unlinked: files.filter((f) => f.at.group === "unlinked"),
  };
}

/** The same from the screen's state (a key reads it outside a drawing). */
function offPageGroupsOf(state: CompareState): OffPageGroups {
  const view = viewOf(state.review, state.branchmap?.round);
  const section = view ? refactoringOf([...view.byId.values()], view.round) : null;
  return offPageGroups(
    state.branchmap?.files ?? [],
    view,
    new Set(section?.api.map((i) => i.id) ?? []),
  );
}

/**
 * The files of «Only code changed» in the order the block draws them: the files of one edit made in many (largest first), then
 * the rest. The block stands in the section «Refactoring», above «Off the page»; it speaks of pages with no item only.
 */
function quietFilesOf(state: CompareState): MapFile[] {
  const view = viewOf(state.review, state.branchmap?.round);
  const section = view ? refactoringOf([...view.byId.values()], view.round) : null;
  if (!section) return [];
  const quiet = new Set(
    section.quiet.map((i) => (i.subject.kind === "file" ? i.subject.path : i.id)),
  );
  const files = (state.branchmap?.files ?? []).filter(
    (f) => quiet.has(f.path) && isQuietFile(f, state.entries),
  );
  const { same, other } = byEdit(files);
  return [...same.flat(), ...other];
}

/**
 * The paths a person can open in the strip, in the order the panel draws them: the files of «Only code changed», the cards of lines no item shows, the blocks of looks, then the files not
 * checked, then those linked to nothing, then the migrations that change rows. J / K walk it.
 */
function openableFiles(state: CompareState): string[] {
  const g = offPageGroupsOf(state);
  return [
    ...new Set(
      [
        ...quietFilesOf(state),
        ...g.unshown,
        ...g.inPart,
        ...g.cannotSee,
        ...g.afterAction,
        ...g.unseen,
        ...g.unlinked,
        ...g.rows,
      ].map((f) => f.path),
    ),
  ];
}

/** The file J (1) or K (−1) goes to from the open one: the next of the list, stopping at its ends; null — nowhere to go. */
export function stepFile(state: CompareState, by: 1 | -1): string | null {
  const paths = openableFiles(state);
  const at = state.openFile === null ? -1 : paths.indexOf(state.openFile);
  // An open file the list does not hold (a lockfile, a file of the strip's own asking): J goes to the first, K to the last.
  const to = at < 0 ? (by > 0 ? 0 : paths.length - 1) : at + by;
  return paths[to] ?? null;
}

/** The name of the block of «Off the page» the file is in, for the strip's head (`FILE_STRIP.group`). */
export function fileGroupOf(
  state: CompareState,
  path: string,
): "unlinked" | "unseen" | "cannot-see" | "after-action" | "in-part" | "quiet" | "other" {
  const g = offPageGroupsOf(state);
  const has = (list: readonly MapFile[]) => list.some((f) => f.path === path);
  if (has(quietFilesOf(state))) return "quiet";
  if (has(g.inPart)) return "in-part";
  if (has(g.cannotSee)) return "cannot-see";
  if (has(g.afterAction)) return "after-action";
  if (has(g.unseen)) return "unseen";
  if (has(g.unlinked)) return "unlinked";
  return "other";
}
