// The comment box always
// has someone to speak to. Its target, in order: an ask (`state.composer` made the draft's `asked`), the selected item, the file
// open in the strip, the whole branch (`BRANCH_UID`). Pure, so the order is one function the box and its tests read.
import type { MapFile } from "../../../../branchmap/types.js";
import type { FileSubject } from "../../../../review/types.js";
import { BRANCH_UID, fileUid } from "../../../../review/uid.js";
import type { CompareState, ComposerTarget } from "../model";

/** What is in front of the person: the selected item (an entry or a task), else the open file's uid; null — nothing. */
export function hereOf(state: Pick<CompareState, "selection" | "openFile">): string | null {
  return state.selection?.uid ?? (state.openFile !== null ? fileUid(state.openFile) : null);
}

/** The box's target: the ask, else what is in front, else the whole branch. */
export function composerTargetOf(
  asked: ComposerTarget | null,
  here: string | null,
): ComposerTarget {
  return asked ?? { item: here ?? BRANCH_UID, mode: "comment" };
}

/** The target is the whole branch. */
export const isBranch = (target: Pick<ComposerTarget, "item"> | null): boolean =>
  target?.item === BRANCH_UID;

/**
 * A file as a subject of the box when the review has no item of it yet (a comment makes it): from the branch map. A file
 * the map does not know — undefined.
 */
export function fileSubjectOf(
  files: readonly MapFile[] | undefined,
  uid: string,
): FileSubject | undefined {
  const f = files?.find((x) => fileUid(x.path) === uid);
  if (!f) return undefined;
  return {
    kind: "file",
    uid,
    label: f.path.slice(f.path.lastIndexOf("/") + 1),
    detail: `+${f.added} −${f.removed}`,
    path: f.path,
    added: f.added,
    removed: f.removed,
    group: f.at.group as FileSubject["group"],
  };
}
