// The branch's files by what holds them in a review not made of edits (an older commit's, the beat before the first map) — one
// reading for «nothing changed on this page» (NothingChanged.tsx), the strip's head (FileStrip.tsx) and J / K of an open file
// (keys.ts: the next file is the next of this list, not a guess). The panel draws no card of a file any more. Pure.

import type { MapFile } from "../../../../branchmap/types.js";
import { fileWaitOf } from "../../../../review/counting.js";
import type { CompareState } from "../model";
import { isNotChecked, type ReviewView, rootsOfView, viewOf } from "../review/state";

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

/** The files of the branch map by what holds each. */
export function offPageGroups(files: readonly MapFile[], view: ReviewView | null): OffPageGroups {
  // «One cause — one item»: the file of a Root cause of this round is that item's, not a card of its own (`fileWaitOf`:
  // but for a page compared in part).
  const r = rootsOfView(view);
  const waitOf = (f: MapFile) => fileWaitOf(f.at, f.path, r.files, r.same);
  const judged = (f: MapFile) => r.files.has(f.path) && waitOf(f) === null;
  // A server file with lines a client still reads is the card of «Decide» (`unshown`), not «covered».
  const byItem = (f: MapFile) => f.at.group === "backend" && waitOf(f) !== "unshown";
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
  return offPageGroups(state.branchmap?.files ?? [], viewOf(state.review, state.branchmap?.round));
}

/**
 * The paths a person can open in the strip, in one order: the files with lines no item shows, those of looks, then the files not
 * checked, then those linked to nothing, then the migrations that change rows. J / K walk it.
 */
function openableFiles(state: CompareState): string[] {
  const g = offPageGroupsOf(state);
  return [
    ...new Set(
      [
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

/** What holds the file, for the strip's head (`FILE_STRIP.group`). */
export function fileGroupOf(
  state: CompareState,
  path: string,
): "unlinked" | "unseen" | "cannot-see" | "after-action" | "in-part" | "other" {
  const g = offPageGroupsOf(state);
  const has = (list: readonly MapFile[]) => list.some((f) => f.path === path);
  if (has(g.inPart)) return "in-part";
  if (has(g.cannotSee)) return "cannot-see";
  if (has(g.afterAction)) return "after-action";
  if (has(g.unseen)) return "unseen";
  if (has(g.unlinked)) return "unlinked";
  return "other";
}
