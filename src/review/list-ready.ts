// «Ready to merge» as the list of reviews says it — away from git, from what the keeper's events tell of the pair. The
// merge refuses by the branch's code (review/reviewed-code.ts: `new-commit`, `stopped`, `base-moved`, `uncommitted`,
// `merged`, `reset`); `twinfork status` and the status line read that rule itself. The list cannot run git, so it reads
// the same facts as the pair carries them: code of the branch
// the review has not taken up (`behind.branch` — new commits, the branch taking main in), a snapshot of uncommitted
// work, the branch in main or set back to it, a review not up. Pure: portal and node read it alike.
import type { Pair } from "../types.js";

/** As much of the pair as the answer reads. */
export type ListedPair = Pick<
  Pair,
  "status" | "liveness" | "snapshot" | "behind" | "older" | "start"
>;

/**
 * The branch is no longer one to merge: in main (`merged`), set back to it (`reset`), or gone. After it nothing says «ready
 * to merge» — not the list, the screen, `twinfork status`, nor the review's own answer (review/routes.ts): one rule (the answer once said `ready: true` where the screen and the CLI said «merged»).
 */
export const mergedAway = (p: Pick<Pair, "liveness">): boolean =>
  p.liveness === "merged" || p.liveness === "reset" || p.liveness === "branch-gone";

/**
 * Whether the list may say «ready to merge»: the review is (`ready`, review/readiness.ts) and nothing the pair shows makes the merge refuse it.
 */
export function saysReadyToMerge(p: ListedPair, ready: boolean): boolean {
  if (!ready || p.status !== "ready") return false;
  if (mergedAway(p)) return false;
  // A merge that would conflict with main is refused — nothing promises it.
  // The branch it began on goes into main before it.
  return !p.snapshot && !p.behind?.branch && !p.behind?.conflict && !p.older && !p.start;
}
