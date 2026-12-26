// The branch's diff where its agent works, as the agent's check reads it (`twinfork replay --reasons`): with the work
// not committed there. The agent is told to check its reasons before it commits — a check of HEAD alone answered
// «All 0 changed pieces are in a reason» over code written a minute ago, and named every line of it as «no changed line».
import { runGitSync } from "../git/runner.js";
import { snapshotOf } from "../git/snapshot.js";
import { CODE_PATHSPEC } from "../twinfork-files.js";
import { piecesDiff } from "./fragments.js";

export interface WorkDiff {
  /** What the diff runs to: the folder's snapshot when it has work not committed, else its HEAD. */
  head: string;
  diff: string;
  /** The work not committed could not be read: why. The diff is the last commit's alone — said, not passed over. */
  unread?: string;
}

/**
 * `base`..the folder as it stands. The snapshot is the one a review of this folder shows (src/git/snapshot.ts), so the
 * check and the review read the same lines; it cannot be taken — HEAD, and `unread` says why.
 */
/** The code of the two commits is the same: a line has the same number in both. A commit that is not here is no such one. */
export const sameCode = (top: string, a: string, b: string): boolean =>
  runGitSync(top, ["diff", "--quiet", a, b, "--", ...CODE_PATHSPEC], { okCodes: [1, 128] }).code ===
  0;

export async function workDiff(top: string, base: string): Promise<WorkDiff> {
  const snapshot = await snapshotOf(top).then(
    (taken) => ({ sha: taken?.sha }),
    (e: Error) => ({ sha: undefined, unread: e.message }),
  );
  const head = snapshot.sha ?? runGitSync(top, ["rev-parse", "HEAD"]).stdout.toString().trim();
  const diff = runGitSync(top, [
    ...piecesDiff(base, head),
    "--",
    ...CODE_PATHSPEC,
  ]).stdout.toString();
  return { head, diff, ...("unread" in snapshot ? { unread: snapshot.unread } : {}) };
}
