// A branch whose every commit main has already: its merge-base with main is its own tip, so a review of it would compare
// the branch with itself. Git alone cannot tell it from a branch just made with no commit yet — that one a review may start on (src/git/branches.ts), so the two are told apart
// by where the tip lies: a merge (`--no-ff`, as Twinfork merges) takes the branch's line in as a second parent, a new
// branch stands on main's own line. A fast-forward leaves no trace: only a pair that knew the branch tells it.
// The other way round, a new branch made on a commit of a merged line is taken for that line: nothing to compare either way.
import { git, isAncestor } from "./index.js";

/** `tip` is in `main` through a merge: an ancestor of it, off its first-parent line. */
export async function mergedInto(root: string, tip: string, main: string): Promise<boolean> {
  if (!(await isAncestor(root, tip, main))) return false;
  // Main's own line down to what `tip` has: the oldest of these commits stands on the newest one of the line `tip` has.
  const line = await git(root, ["rev-list", "--first-parent", "--parents", main, `^${tip}`]);
  if (!line) return false;
  const onto = line.split("\n").at(-1)?.split(" ")[1];
  return onto !== tip;
}

/** Why a review of it does not start, and the way on. */
export const inMainAlready = (branch: string, main: string): string =>
  `every commit of “${branch}” is in ${main} already: nothing to compare — the review starts from new work on the branch`;
