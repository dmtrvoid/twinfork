// Which branches the middle of the start screen lists, and in what order:
// the list's own order, the branches with no review and those whose review is starting. A
// branch just started stays where it was, so the row under the pointer is the same branch a moment later. Pure.
import type { BranchInfo, Pair } from "../../../types.js";

export interface BranchTableRow {
  branch: BranchInfo;
  /** Its review is starting: the row keeps its place and says so, nothing is pressed in it. */
  starting: boolean;
}

export function branchTableRows(
  branches: readonly BranchInfo[],
  pairs: readonly Pick<Pair, "branch" | "status">[],
): BranchTableRow[] {
  const reviews = new Map<string, Array<Pair["status"]>>();
  for (const p of pairs) reviews.set(p.branch, [...(reviews.get(p.branch) ?? []), p.status]);
  return branches.flatMap((branch): BranchTableRow[] => {
    const has = reviews.get(branch.name);
    if (!has) return [{ branch, starting: false }];
    return has.includes("starting") ? [{ branch, starting: true }] : [];
  });
}
