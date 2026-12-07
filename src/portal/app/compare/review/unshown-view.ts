// The files of the review with lines no item shows, as the panel's head, the card and
// the decision bar read them. Hooks only, no component: the bar must not import the card's module (a cycle that broke the
// production bundle — the panel did not draw).
import { useMemo } from "react";
import {
  beyondFilesOf,
  openBeyond,
  openUnshownLines,
  rowsIn,
  type UnshownFile,
  unshownFilesOf,
} from "../../../../review/unshown-rows.js";
import { useReviewView } from "./state";

/** The files of the review with lines no item shows, accepted ones too; [] — none (or no review yet). */
export function useUnshown(): UnshownFile[] {
  const view = useReviewView();
  return useMemo(() => (view ? unshownFilesOf([...view.byId.values()], view.round) : []), [view]);
}

/** The files that wait by their place with runs the screen cannot prove (`beyondFilesOf`); [] — none. */
export function useBeyondFiles(): UnshownFile[] {
  const view = useReviewView();
  return useMemo(() => (view ? beyondFilesOf([...view.byId.values()], view.round) : []), [view]);
}

/**
 * The head's number: the files not decided yet, their lines, and the runs the screen cannot prove — of those files and of
 * the files that wait by their place.
 */
export function useUnshownOpen(): { files: number; lines: number; beyond: number } {
  const all = useUnshown();
  const placed = useBeyondFiles();
  return useMemo(
    () => ({
      files: all.filter((f) => !f.accepted).length,
      lines: openUnshownLines(all),
      beyond: rowsIn(openBeyond([...all, ...placed])),
    }),
    [all, placed],
  );
}
